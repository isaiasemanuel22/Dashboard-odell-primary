export type DbFileUploadFn = (file: File) => Promise<string>;

export interface DbFileUploadStagedItem {
  id: string;
  file: File;
  previewUrl: string;
}

export interface DbFileUploadCard {
  kind: 'saved' | 'pending';
  key: string;
  source: string | File;
  preview: string;
}

/** Foto sobre la que se pidió «Editar»: `key` es la URL o el id pendiente. */
export interface DbFileUploadEditTarget {
  kind: 'saved' | 'pending';
  key: string;
  source: string | File;
}
