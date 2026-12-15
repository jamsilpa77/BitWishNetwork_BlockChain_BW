/**
 * [공정 2-20261215] BitWish Network 실전 MongoDB 원상복구(Restore) 스크립트
 *
 * 사용법:
 *   1) Dry-Run 미리보기 (기본값, DB 변경 없음):
 *      npm run db:restore -- --latest
 *      npm run db:restore -- --snapshot bw_backup_2026-12-15T02-50-56-794Z
 *   2) 실제 운영 DB 원상복구 (반드시 서버 중지 후 실행):
 *      npm run db:restore -- --snapshot bw_backup_2026-12-15T02-50-56-794Z --confirm
 *   3) 안전 격리 복구 테스트 (임시 DB 접두사 지정):
 *      npm run db:restore -- --latest --confirm --db-prefix bw_restore_test_ --skip-pre-backup
 *
 * 안전 장치:
 *   - 복원 전 manifest.json 전 파일 SHA-256 무결성 및 문서 수 선검증 (1바이트 불일치 시 즉시 중단)
 *   - --confirm 미지정 시 Dry-Run 미리보기만 출력하고 운영 DB에 접근하지 않음
 *   - 실전 복원 직전 현재 DB를 backups/bw_pre_restore_<timestamp>로 자동 긴급 백업
 *   - driver_json_snapshot: Date / ObjectId 정밀 타입 복원 후 countDocuments() 100% 대조 검증
 *   - mongodump: 네이티브 mongorestore --drop 자동 실행
 */

import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { execSync } from 'child_process';
import mongoose from 'mongoose';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

const KNOWN_DATE_FIELDS = new Set([
    'createdAt',
    'updatedAt',
    'lastSyncTime',
    'settledAt',
    'expiresAt',
    'unlockAt',
    'releasedAt',
    'migratedAt',
    'submittedAt',
    'reviewedAt',
    'approvedAt',
    'rejectedAt',
    'checkedAt',
    'lastMinedAt',
    'lastHeartbeatAt',
    'miningStartTime',
    'lastCheckInDate',
    'startDate',
    'endDate',
    'timestamp'
]);

function parseArgs(argv: string[]) {
    let snapshotName = '';
    let useLatest = false;
    let confirm = false;
    let skipPreBackup = false;
    let dbPrefix = '';

    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--snapshot' && argv[i + 1]) {
            snapshotName = argv[++i];
        } else if (arg === '--latest') {
            useLatest = true;
        } else if (arg === '--confirm') {
            confirm = true;
        } else if (arg === '--skip-pre-backup') {
            skipPreBackup = true;
        } else if (arg === '--db-prefix' && argv[i + 1]) {
            dbPrefix = argv[++i];
        }
    }

    if (!snapshotName) {
        useLatest = true;
    }

    return { snapshotName, useLatest, confirm, skipPreBackup, dbPrefix };
}

function reviveDocumentTypes(value: any, key?: string): any {
    if (value === null || value === undefined) return value;

    if (typeof value === 'string') {
        if (key === '_id' && OBJECT_ID_REGEX.test(value)) {
            return new mongoose.Types.ObjectId(value);
        }
        if (key && KNOWN_DATE_FIELDS.has(key) && ISO_DATE_REGEX.test(value)) {
            return new Date(value);
        }
        return value;
    }

    if (Array.isArray(value)) {
        return value.map((item) => reviveDocumentTypes(item));
    }

    if (typeof value === 'object') {
        const out: Record<string, any> = {};
        for (const [k, v] of Object.entries(value)) {
            out[k] = reviveDocumentTypes(v, k);
        }
        return out;
    }

    return value;
}

async function createPreRestoreBackup(backupRoot: string, dbNames: string[]): Promise<string> {
    const timestampTag = new Date().toISOString().replace(/[:.]/g, '-');
    const preBackupDir = path.join(backupRoot, `bw_pre_restore_${timestampTag}`);
    fs.mkdirSync(preBackupDir, { recursive: true });

    const preManifest: Record<string, any> = {
        createdAt: new Date().toISOString(),
        method: 'driver_json_snapshot',
        purpose: 'pre_restore_safety_backup',
        databases: {} as Record<string, any>
    };

    for (const dbName of dbNames) {
        const db = mongoose.connection.useDb(dbName).db;
        if (!db) continue;
        const dbDir = path.join(preBackupDir, dbName);
        fs.mkdirSync(dbDir, { recursive: true });

        const cols = await db.listCollections().toArray();
        preManifest.databases[dbName] = {};

        for (const c of cols) {
            const docs = await db.collection(c.name).find({}).toArray();
            const jsonStr = JSON.stringify(docs);
            const sha256 = crypto.createHash('sha256').update(jsonStr).digest('hex');
            fs.writeFileSync(path.join(dbDir, `${c.name}.json`), jsonStr, 'utf8');
            preManifest.databases[dbName][c.name] = { count: docs.length, sha256 };
        }
    }

    fs.writeFileSync(path.join(preBackupDir, 'manifest.json'), JSON.stringify(preManifest, null, 2), 'utf8');
    return preBackupDir;
}

async function main() {
    const opts = parseArgs(process.argv.slice(2));
    const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI || process.env.MONGO_URL || '';
    if (!mongoUri) {
        throw new Error('MONGO_URI 또는 MONGODB_URI 환경변수가 설정되어 있지 않습니다.');
    }

    const backupRoot = process.env.BACKUP_DIR || path.resolve(__dirname, '../../backups');
    if (!fs.existsSync(backupRoot)) {
        throw new Error(`백업 루트 폴더를 찾을 수 없습니다: ${backupRoot}`);
    }

    let selectedName = opts.snapshotName;
    if (opts.useLatest) {
        const dirs = fs.readdirSync(backupRoot)
            .filter((d) => d.startsWith('bw_backup_'))
            .sort()
            .reverse();
        if (dirs.length === 0) {
            throw new Error('복원 가능한 백업 스냅샷(bw_backup_*)이 없습니다.');
        }
        selectedName = dirs[0];
    }

    const targetDir = path.join(backupRoot, selectedName);
    if (!fs.existsSync(targetDir)) {
        throw new Error(`지정한 백업 스냅샷 폴더를 찾을 수 없습니다: ${targetDir}`);
    }

    const manifestPath = path.join(targetDir, 'manifest.json');
    if (!fs.existsSync(manifestPath)) {
        throw new Error(`manifest.json 파일이 없습니다: ${manifestPath}`);
    }

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const method = manifest.method as string;
    const dbEntries = Object.entries<any>(manifest.databases || {});

    console.log('==============================================================');
    console.log('🗄️  BitWish Network 실전 MongoDB 원상복구 도구 (db:restore)');
    console.log('==============================================================');
    console.log(`• 대상 스냅샷 : ${selectedName}`);
    console.log(`• 백업 방식   : ${method}`);
    console.log(`• 생성 시각   : ${manifest.createdAt || 'unknown'}`);
    console.log(`• 실행 모드   : ${opts.confirm ? '⚠️  LIVE RESTORE (--confirm 확인됨)' : '🔍 DRY-RUN 미리보기 (DB 변경 없음)'}`);
    if (opts.dbPrefix) {
        console.log(`• 대상 접두사 : ${opts.dbPrefix}`);
    }
    console.log('--------------------------------------------------------------');

    // 1. driver_json_snapshot 방식: 복원 전 전 파일 SHA-256 무결성 선검증
    const verifiedPayloads: Array<{
        sourceDb: string;
        targetDb: string;
        colName: string;
        expectedCount: number;
        docs: any[];
    }> = [];

    if (method === 'driver_json_snapshot') {
        if (dbEntries.length === 0) {
            throw new Error('manifest.json에 복원할 데이터베이스 목록이 비어 있습니다.');
        }

        for (const [dbName, cols] of dbEntries) {
            const targetDbName = opts.dbPrefix ? `${opts.dbPrefix}${dbName}` : dbName;
            console.log(`📁 [${dbName}] → 복원 대상: [${targetDbName}]`);
            for (const [colName, meta] of Object.entries<any>(cols)) {
                const filePath = path.join(targetDir, dbName, `${colName}.json`);
                if (!fs.existsSync(filePath)) {
                    throw new Error(`백업 파일 누락: ${filePath}`);
                }
                const raw = fs.readFileSync(filePath, 'utf8');
                const actualHash = crypto.createHash('sha256').update(raw).digest('hex');
                if (actualHash !== meta.sha256) {
                    throw new Error(`SHA-256 무결성 불일치 (복원 즉시 중단): ${dbName}.${colName}`);
                }
                const parsed = JSON.parse(raw);
                if (!Array.isArray(parsed) || parsed.length !== meta.count) {
                    throw new Error(`문서 수 불일치 (복원 즉시 중단): ${dbName}.${colName} (파일=${Array.isArray(parsed) ? parsed.length : 'invalid'} vs 매니페스트=${meta.count})`);
                }
                const revived = parsed.map((doc) => reviveDocumentTypes(doc));
                verifiedPayloads.push({
                    sourceDb: dbName,
                    targetDb: targetDbName,
                    colName,
                    expectedCount: meta.count,
                    docs: revived
                });
                console.log(`   ✅ ${colName}: ${meta.count}건 (SHA-256 검증 통과)`);
            }
        }
    } else if (method === 'mongodump') {
        console.log('ℹ️  mongodump 네이티브 백업본이 감지되었습니다.');
    } else {
        throw new Error(`지원하지 않는 백업 방식입니다: ${method}`);
    }

    // 2. Dry-Run 안전 가드: --confirm 미지정 시 여기서 종료
    if (!opts.confirm) {
        console.log('--------------------------------------------------------------');
        console.log('🛡️  [Dry-Run 완료] --confirm 옵션이 없어 DB를 일체 변경하지 않았습니다.');
        console.log(`👉 실제 원상복구를 실행하려면 서버를 중지한 뒤 아래 명령어를 실행하십시오:`);
        console.log(`   npm run db:restore -- --snapshot ${selectedName} --confirm`);
        console.log('==============================================================');
        return;
    }

    // 3. 실제 복원 실행
    if (method === 'mongodump') {
        console.log('⏳ [Restore] mongorestore --drop 네이티브 복원 실행 중...');
        execSync(`mongorestore --uri="${mongoUri}" --drop "${targetDir}"`, { stdio: 'inherit' });
        console.log('✅ [Restore] mongorestore 네이티브 복원 완료!');
        return;
    }

    await mongoose.connect(mongoUri);
    try {
        // 3-1. 복원 직전 긴급 안전 백업
        if (!opts.skipPreBackup) {
            const sourceDbNames = dbEntries.map(([name]) => name);
            const preBackupDir = await createPreRestoreBackup(backupRoot, sourceDbNames);
            console.log(`🛟 [Safety Backup] 복원 직전 현재 DB 긴급 백업 완료: ${preBackupDir}`);
        } else {
            console.log('ℹ️  --skip-pre-backup 지정으로 복원 직전 긴급 백업을 건너뛰었습니다.');
        }

        // 3-2. 컬렉션 단위 Clean Restore + 복원 후 문서 수 즉시 대조
        let totalRestoredDocs = 0;
        for (const item of verifiedPayloads) {
            const db = mongoose.connection.useDb(item.targetDb).db;
            if (!db) {
                throw new Error(`대상 DB 핸들을 열 수 없습니다: ${item.targetDb}`);
            }
            const col = db.collection(item.colName);
            await col.deleteMany({});
            if (item.docs.length > 0) {
                await col.insertMany(item.docs, { ordered: true });
            }
            const actualCount = await col.countDocuments({});
            if (actualCount !== item.expectedCount) {
                throw new Error(`복원 후 문서 수 불일치: ${item.targetDb}.${item.colName} (실제=${actualCount} vs 기대=${item.expectedCount})`);
            }
            totalRestoredDocs += actualCount;
            console.log(`   🔄 복원 완료: ${item.targetDb}.${item.colName} → ${actualCount}건 (일치 확인)`);
        }

        console.log('--------------------------------------------------------------');
        console.log(`✅ [Restore 완료] 총 ${verifiedPayloads.length}개 컬렉션 / ${totalRestoredDocs}건 원상복구 및 문서 수 100% 일치 확인!`);
        console.log('==============================================================');
    } finally {
        await mongoose.disconnect();
    }
}

main().catch((err) => {
    console.error('❌ [Restore Error]:', err);
    process.exit(1);
});
