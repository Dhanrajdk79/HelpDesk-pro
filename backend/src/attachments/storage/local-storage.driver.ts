import { promises as fs } from 'fs';
import * as path from 'path';
import { assertStoredName, StorageDriver } from './storage.driver';

/**
 * Saves files in UPLOAD_DIR (default backend/uploads). That folder is NOT served statically;
 * files are only streamed through the authorized download endpoint.
 */
export class LocalStorageDriver implements StorageDriver {
  readonly name = 'local';
  private readonly root: string;

  constructor(uploadDir: string) {
    this.root = path.resolve(uploadDir);
  }

  private resolve(storedName: string): string {
    assertStoredName(storedName);
    const full = path.resolve(this.root, storedName);
    if (path.dirname(full) !== this.root) throw new Error('Path escapes upload directory');
    return full;
  }

  async save(storedName: string, data: Buffer): Promise<void> {
    await fs.mkdir(this.root, { recursive: true });
    await fs.writeFile(this.resolve(storedName), data, { flag: 'wx', mode: 0o640 });
  }

  read(storedName: string): Promise<Buffer> {
    return fs.readFile(this.resolve(storedName));
  }

  async remove(storedName: string): Promise<void> {
    await fs.rm(this.resolve(storedName), { force: true });
  }
}
