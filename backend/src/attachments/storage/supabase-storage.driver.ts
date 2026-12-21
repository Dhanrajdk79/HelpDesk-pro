import { assertStoredName, StorageDriver } from './storage.driver';

/**
 * Stores files in a PRIVATE Supabase Storage bucket (free plan, no card required).
 * Only the backend holds the service key; browsers never receive a bucket URL, so the
 * API's authorization checks still decide who may download a file.
 */
export class SupabaseStorageDriver implements StorageDriver {
  readonly name = 'supabase';

  constructor(
    private readonly baseUrl: string,
    private readonly serviceKey: string,
    private readonly bucket: string,
  ) {
    if (!baseUrl || !serviceKey || !bucket) {
      throw new Error('SUPABASE_URL, SUPABASE_SERVICE_KEY and SUPABASE_BUCKET are required when STORAGE_DRIVER=supabase');
    }
  }

  private url(kind: 'object' | 'authenticated', storedName: string): string {
    assertStoredName(storedName);
    const root = this.baseUrl.replace(/\/+$/, '');
    const prefix = kind === 'object' ? 'object' : 'object/authenticated';
    return `${root}/storage/v1/${prefix}/${encodeURIComponent(this.bucket)}/${storedName}`;
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    return { apikey: this.serviceKey, Authorization: `Bearer ${this.serviceKey}`, ...extra };
  }

  async save(storedName: string, data: Buffer, mimeType: string): Promise<void> {
    const res = await fetch(this.url('object', storedName), {
      method: 'POST',
      headers: this.headers({ 'Content-Type': mimeType, 'x-upsert': 'false' }),
      body: new Uint8Array(data),
    });
    if (!res.ok) throw new Error(`Supabase upload failed with status ${res.status}`);
  }

  async read(storedName: string): Promise<Buffer> {
    const res = await fetch(this.url('authenticated', storedName), { headers: this.headers() });
    if (!res.ok) throw new Error(`Supabase download failed with status ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }

  async remove(storedName: string): Promise<void> {
    await fetch(this.url('object', storedName), { method: 'DELETE', headers: this.headers() });
  }
}
