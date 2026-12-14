/**
 * [공정 4-20261213] 백업 무결성 검증 및 복구 리허설 스크립트
 * - 최신 백업 폴더(manifest.json)의 SHA-256 해시 검증
 * - 임시 검증 DB(bitwish_restore_rehearsal)로 복원 테스트 수행 후 깔끔하게 Drop 정리
 */

import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import mongoose from 'mongoose';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

async function main() {
    const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI || process.env.MONGO_URL || '';
    if (!mongoUri) throw new Error('MONGO_URI 또는 MONGODB_URI가 설정되어 있지 않습니다.');

    const backupRoot = process.env.BACKUP_DIR || path.resolve(__dirname, '../../backups');
    if (!fs.existsSync(backupRoot)) throw new Error(`백업 폴더가 없습니다: ${backupRoot}`);

    const dirs = fs.readdirSync(backupRoot)
        .filter(d => d.startsWith('bw_backup_'))
        .sort()
        .reverse();
    if (dirs.length === 0) throw new Error('복구 검증할 백업 스냅샷이 없습니다.');

    const latestDir = path.join(backupRoot, dirs[0]);
    const manifestPath = path.join(latestDir, 'manifest.json');
    if (!fs.existsSync(manifestPath)) throw new Error('manifest.json이 없습니다.');

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    console.log(`🔍 [Restore Rehearsal] 대상 스냅샷: ${dirs[0]} (방식: ${manifest.method})`);

    if (manifest.method === 'driver_json_snapshot') {
        await mongoose.connect(mongoUri);
        const testDb = mongoose.connection.useDb('bitwish_restore_rehearsal').db!;
        try {
            for (const [dbName, cols] of Object.entries<any>(manifest.databases || {})) {
                for (const [colName, meta] of Object.entries<any>(cols)) {
                    const filePath = path.join(latestDir, dbName, `${colName}.json`);
                    const raw = fs.readFileSync(filePath, 'utf8');
                    const actualHash = crypto.createHash('sha256').update(raw).digest('hex');
                    if (actualHash !== meta.sha256) {
                        throw new Error(`SHA-256 무결성 불일치: ${dbName}.${colName}`);
                    }
                    const docs = JSON.parse(raw);
                    if (docs.length > 0) {
                        const rehearsalCol = testDb.collection(`${dbName}__${colName}`);
                        await rehearsalCol.insertMany(docs);
                        const insertedCount = await rehearsalCol.countDocuments({});
                        if (insertedCount !== meta.count) {
                            throw new Error(`문서 수 불일치: ${dbName}.${colName} (${insertedCount} vs ${meta.count})`);
                        }
                    }
                }
            }
            console.log('✅ [Restore Rehearsal] 전 컬렉션 SHA-256 해시 & 임시 DB 복원 문서 수 100% 일치 확인!');
        } finally {
            await testDb.dropDatabase().catch(() => { });
            await mongoose.disconnect();
        }
    }
}

main().catch((err) => {
    console.error('❌ [Restore Rehearsal Error]:', err);
    process.exit(1);
});
