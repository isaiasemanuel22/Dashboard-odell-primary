import { PhotoBackground } from '../../common/interfaces';

export function mapPhotoBackgroundFromDb(row: {
  id: string;
  name: string;
  url: string;
  createdAt: Date;
}): PhotoBackground {
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    createdAt: row.createdAt.toISOString(),
  };
}

export function mapPhotoBackgroundToDb(background: PhotoBackground) {
  return {
    id: background.id,
    name: background.name,
    url: background.url,
    createdAt: new Date(background.createdAt),
  };
}
