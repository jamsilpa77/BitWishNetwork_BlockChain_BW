/**
 * [공정 4-20261213] MongoDB 자동 스냅샷 백업 & 30일 보존(Retention) 스크립트
 * - mongodump 바이너리 존재 시 네이티브 mongodump 실행, 미설치 시 MongoDB 드라이버 기반 JSON 스냅샷 백업 수행
 * - bitwish_mining 및 bitwish_network 전 컬렉션 백업 + SHA-256 매니페스트 생성
 * - 30일 초과 과거 백업 폴더 자동 정리
 */

import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { execSync } from 'child_process';
import mongoose from 'mongoose';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

async function main() {
    const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI || process.env.MONGO_URL || '';
    if (!mongoUri) throw new Error('MONGO_URI 또는 MONGODB_URI가 설정되어 있지 않습니다.');

    const backupRoot = process.env.BACKUP_DIR || path.resolve(__dirname, '../../backups');
    if (!fs.existsSync(backupRoot)) fs.mkdirSync(backupRoot, { recursive: true });

    const timestampTag = new Date().toISOString().replace(/[:.]/g, '-');
    const targetDir = path.join(backupRoot, `bw_backup_${timestampTag}`);
    fs.mkdirSync(targetDir, { recursive: true });

    // 1. 네이티브 mongodump 시도
    let usedMongodump = false;
    try {
        execSync(`mongodump --uri="${mongoUri}" --out="${targetDir}"`, { stdio: 'pipe' });
        usedMongodump = true;
        console.log(`✅ [Backup] mongodump 네이티브 백업 완료: ${targetDir}`);
    } catch {
        // mongodump 미설치 시 JSON 스냅샷 백업으로 자동 진행
    }

    const manifest: Record<string, any> = {
        createdAt: new Date().toISOString(),
        method: usedMongodump ? 'mongodump' : 'driver_json_snapshot',
        databases: {} as Record<string, any>
    };

    if (!usedMongodump) {
        await mongoose.connect(mongoUri);
        try {
            const dbNames = ['bitwish_mining', 'bitwish_network'];
            for (const dbName of dbNames) {
                const db = mongoose.connection.useDb(dbName).db;
                if (!db) continue;
                const dbDir = path.join(targetDir, dbName);
                fs.mkdirSync(dbDir, { recursive: true });

                const cols = await db.listCollections().toArray();
                manifest.databases[dbName] = {};

                for (const c of cols) {
                    const docs = await db.collection(c.name).find({}).toArray();
                    const jsonStr = JSON.stringify(docs);
                    const sha256 = crypto.createHash('sha256').update(jsonStr).digest('hex');
                    fs.writeFileSync(path.join(dbDir, `${c.name}.json`), jsonStr, 'utf8');
                    manifest.databases[dbName][c.name] = { count: docs.length, sha256 };
                }
            }
            console.log(`✅ [Backup] JSON 스냅샷 백업 완료: ${targetDir}`);
        } finally {
            await mongoose.disconnect();
        }
    }

    fs.writeFileSync(path.join(targetDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

    // 2. 30일 초과 백업 자동 정리
    const retentionMs = 30 * 24 * 60 * 60 * 1000;
    const now = Date.now();
    let purgedCount = 0;
    for (const entry of fs.readdirSync(backupRoot)) {
        if (!entry.startsWith('bw_backup_')) continue;
        const full = path.join(backupRoot, entry);
        const stat = fs.statSync(full);
        if (stat.isDirectory() && now - stat.mtimeMs > retentionMs) {
            fs.rmSync(full, { recursive: true, force: true });
            purgedCount++;
        }
    }
    console.log(`🧹 [Backup] 30일 보존 정책 점검 완료 (만료 삭제: ${purgedCount}건)`);
}

main().catch((err) => {
    console.error('❌ [Backup Error]:', err);
    process.exit(1);
});
