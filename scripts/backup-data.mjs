import 'dotenv/config';
import Database from 'better-sqlite3';
import { chmodSync, copyFileSync, existsSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDirectory = path.resolve(process.env.STUDYOS_DATA_DIR || path.join(os.homedir(), '.studyos'));
const backupDirectory = path.resolve(process.env.STUDYOS_BACKUP_DIR || path.join(os.homedir(), '.studyos-backups'));
const relativeBackupPath = path.relative(projectRoot, backupDirectory);
if (relativeBackupPath === '' || (!relativeBackupPath.startsWith(`..${path.sep}`) && relativeBackupPath !== '..' && !path.isAbsolute(relativeBackupPath))) {
  throw new Error('STUDYOS_BACKUP_DIR must be outside the repository to keep private user data out of Git.');
}

const sourcePath = path.join(dataDirectory, 'studyos.db');
if (!existsSync(sourcePath)) {
  throw new Error(`StudyOS database not found at ${sourcePath}. Start the server once to initialize it.`);
}

mkdirSync(backupDirectory, { recursive: true, mode: 0o700 });
chmodSync(backupDirectory, 0o700);
const stamp = new Date().toISOString().replaceAll(':', '-');
const snapshotDirectory = path.join(backupDirectory, `studyos-${stamp}`);
mkdirSync(snapshotDirectory, { mode: 0o700 });

const destinationPath = path.join(snapshotDirectory, 'studyos.db');
const database = new Database(sourcePath, { readonly: true, fileMustExist: true });
try {
  await database.backup(destinationPath);
} finally {
  database.close();
}
chmodSync(destinationPath, 0o600);

for (const filename of ['ai-config.enc', 'ai-config.key']) {
  const source = path.join(dataDirectory, filename);
  if (existsSync(source)) {
    const destination = path.join(snapshotDirectory, filename);
    copyFileSync(source, destination);
    chmodSync(destination, 0o600);
  }
}

console.log(`Private StudyOS data snapshot created at ${snapshotDirectory}`);
