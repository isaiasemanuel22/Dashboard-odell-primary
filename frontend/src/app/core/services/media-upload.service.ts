import { Injectable, inject } from '@angular/core';
import { Observable, defer, map, switchMap } from 'rxjs';
import { ProductsService } from './products.service';
import { UploadedAttachmentMeta } from '../../components/dashboard-form/db-attachment-upload/db-attachment-upload.types';

export type AttachmentUploadFolder = 'orders' | 'quotes' | 'chats';

@Injectable({ providedIn: 'root' })
export class MediaUploadService {
  private readonly productsService = inject(ProductsService);

  /**
   * Sube vía POST /api/upload; el backend guarda en Firebase Storage. Las fotos
   * que pasan el límite se achican antes.
   */
  uploadProductImage(file: File): Observable<string> {
    return defer(async () => {
      // Aparte: así el editor de fotos no entra en la carga inicial.
      const { uploadablePhoto } = await import(
        '../../photo-editor/photo-files.util'
      );
      return uploadablePhoto(file);
    }).pipe(
      switchMap((photo) => this.productsService.uploadImage(photo)),
      map((result) => result.url),
    );
  }

  uploadProductAttachment(file: File): Observable<UploadedAttachmentMeta> {
    return this.productsService.uploadAttachment(file);
  }

  /** Adjuntos de pedidos, presupuestos y chats (carpeta propia en el storage). */
  uploadDocumentAttachment(
    file: File,
    folder: AttachmentUploadFolder,
  ): Observable<UploadedAttachmentMeta> {
    return this.productsService.uploadAttachment(file, folder);
  }
}
