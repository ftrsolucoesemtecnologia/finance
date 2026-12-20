import React, { useEffect, useRef, useState } from 'react';
import {
  AttachmentKind,
  PayableAttachmentMeta,
  PreparedAttachmentDraft,
} from '../types';
import {
  ATTACHMENT_ACCEPT_ATTR,
  chunksToBlobUrl,
  formatFileSize,
  isImageMime,
  isPdfMime,
  prepareAttachmentFile,
  triggerBlobDownload,
} from '../utils/attachments';
import { formatBRL, formatDateBR } from '../utils/finance';

export interface AttachmentsModalTarget {
  refId: string;
  title: string;
  subtitle: string;
  amount: number;
  date: string;
}

interface AttachmentsModalProps {
  target: AttachmentsModalTarget | null;
  attachments: PayableAttachmentMeta[];
  onClose: () => void;
  onUploadAttachment: (transactionId: string, draft: PreparedAttachmentDraft) => Promise<void>;
  onDeleteAttachment: (attachment: PayableAttachmentMeta) => Promise<void>;
  onFetchAttachmentChunks: (attachmentId: string) => Promise<string[]>;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const AttachmentsModal: React.FC<AttachmentsModalProps> = ({
  target,
  attachments,
  onClose,
  onUploadAttachment,
  onDeleteAttachment,
  onFetchAttachmentChunks,
  onShowToast,
}) => {
  const [uploadKind, setUploadKind] = useState<AttachmentKind>('bill');
  const [isUploading, setIsUploading] = useState(false);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [previewItem, setPreviewItem] = useState<PayableAttachmentMeta | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [busyDeleteId, setBusyDeleteId] = useState<string | null>(null);
  const [busyDownloadId, setBusyDownloadId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const blobUrlRef = useRef<string | null>(null);

  const revokeCurrentBlob = () => {
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
    setPreviewBlobUrl(null);
  };

  useEffect(() => {
    return () => {
      revokeCurrentBlob();
    };
  }, []);

  useEffect(() => {
    revokeCurrentBlob();
    setPreviewItem(null);
    setUploadKind('bill');
  }, [target?.refId]);

  if (!target) return null;

  const targetAttachments = attachments.filter((a) => a.transactionId === target.refId);

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setIsUploading(true);
    let successCount = 0;

    try {
      for (const file of Array.from(fileList)) {
        try {
          const draft = await prepareAttachmentFile(file, uploadKind);
          await onUploadAttachment(target.refId, draft);
          successCount++;
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Erro ao processar arquivo.';
          onShowToast(`${file.name}: ${message}`, 'error');
        }
      }
      if (successCount > 0) {
        onShowToast(
          successCount === 1
            ? 'Anexo salvo na nuvem com sucesso!'
            : `${successCount} anexos salvos na nuvem com sucesso!`
        );
      }
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handlePreview = async (item: PayableAttachmentMeta) => {
    if (previewItem?.id === item.id && previewBlobUrl) {
      revokeCurrentBlob();
      setPreviewItem(null);
      return;
    }

    setIsLoadingPreview(true);
    setPreviewItem(item);
    revokeCurrentBlob();

    try {
      const chunks = await onFetchAttachmentChunks(item.id);
      if (chunks.length === 0) {
        onShowToast('Não foi possível carregar o conteúdo deste anexo.', 'error');
        setPreviewItem(null);
        return;
      }
      const url = chunksToBlobUrl(chunks, item.mimeType);
      blobUrlRef.current = url;
      setPreviewBlobUrl(url);
    } catch {
      onShowToast('Erro ao carregar o arquivo da nuvem.', 'error');
      setPreviewItem(null);
    } finally {
      setIsLoadingPreview(false);
    }
  };

  const handleDownload = async (item: PayableAttachmentMeta) => {
    if (previewItem?.id === item.id && previewBlobUrl) {
      triggerBlobDownload(previewBlobUrl, item.fileName);
      return;
    }

    setBusyDownloadId(item.id);
    try {
      const chunks = await onFetchAttachmentChunks(item.id);
      if (chunks.length === 0) {
        onShowToast('Arquivo vazio ou indisponível.', 'error');
        return;
      }
      const url = chunksToBlobUrl(chunks, item.mimeType);
      triggerBlobDownload(url, item.fileName);
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch {
      onShowToast('Erro ao baixar o arquivo.', 'error');
    } finally {
      setBusyDownloadId(null);
    }
  };

  const handleDelete = async (item: PayableAttachmentMeta) => {
    setBusyDeleteId(item.id);
    try {
      await onDeleteAttachment(item);
      if (previewItem?.id === item.id) {
        revokeCurrentBlob();
        setPreviewItem(null);
      }
    } finally {
      setBusyDeleteId(null);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (!isUploading) {
      void handleFilesSelected(e.dataTransfer.files);
    }
  };

  return (
    <div
      id="attachmentsModal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto"
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-2xl w-full border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
              <i className="fa-solid fa-paperclip text-brand-500"></i>
              <span>Anexos da Conta</span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 font-medium truncate mt-0.5">
              {target.title}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {target.subtitle} • Venc. {formatDateBR(target.date)} •{' '}
              <span className="font-semibold text-rose-600 dark:text-rose-400">
                {formatBRL(target.amount)}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              revokeCurrentBlob();
              onClose();
            }}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5 overflow-y-auto flex-1">
          {/* Upload Area */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Adicionar novo arquivo
              </span>
              <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200/80 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setUploadKind('bill')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                    uploadKind === 'bill'
                      ? 'bg-brand-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <i className="fa-regular fa-file-pdf mr-1"></i> Conta / Boleto
                </button>
                <button
                  type="button"
                  onClick={() => setUploadKind('receipt')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                    uploadKind === 'receipt'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <i className="fa-solid fa-receipt mr-1"></i> Comprovante
                </button>
              </div>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => !isUploading && fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-xl p-4 text-center cursor-pointer transition-colors ${
                isDragging
                  ? 'border-brand-500 bg-brand-50/70 dark:bg-brand-500/10'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 hover:border-brand-400 hover:bg-brand-50/40 dark:hover:bg-slate-800/70'
              } ${isUploading ? 'opacity-65 cursor-wait' : ''}`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={ATTACHMENT_ACCEPT_ATTR}
                onChange={(e) => void handleFilesSelected(e.target.files)}
                className="hidden"
              />
              {isUploading ? (
                <div className="flex items-center justify-center gap-2 py-1 text-xs font-semibold text-brand-600 dark:text-brand-400">
                  <i className="fa-solid fa-spinner fa-spin"></i>
                  <span>Otimizando e enviando para a nuvem...</span>
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-brand-500 shadow-xs">
                    <i className="fa-solid fa-cloud-arrow-up"></i>
                  </div>
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Clique para enviar {uploadKind === 'bill' ? 'a conta / boleto' : 'o comprovante'} ou
                    arraste aqui
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Aceita PDF, print, foto ou imagem (JPG, PNG, WEBP, GIF) • Máx. 5 MB por arquivo
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Attachments List */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Arquivos anexados ({targetAttachments.length})
              </span>
            </div>

            {targetAttachments.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-8 text-center px-4">
                <i className="fa-regular fa-folder-open text-2xl text-slate-300 dark:text-slate-600 mb-2"></i>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Nenhum PDF ou imagem anexado ainda nesta conta.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {targetAttachments.map((item) => {
                  const isPdf = isPdfMime(item.mimeType);
                  const isSelected = previewItem?.id === item.id;

                  return (
                    <div
                      key={item.id}
                      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl border transition-colors ${
                        isSelected
                          ? 'border-brand-400 bg-brand-50/50 dark:border-brand-500/60 dark:bg-brand-500/10'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                            isPdf
                              ? 'bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400'
                              : 'bg-sky-100 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400'
                          }`}
                        >
                          <i
                            className={`fa-solid ${isPdf ? 'fa-file-pdf' : 'fa-file-image'} text-sm`}
                          ></i>
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {item.fileName}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[10px]">
                            <span
                              className={`px-1.5 py-0.5 rounded font-semibold ${
                                item.kind === 'receipt'
                                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                  : 'bg-brand-100 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300'
                              }`}
                            >
                              {item.kind === 'receipt' ? 'Comprovante' : 'Conta / Boleto'}
                            </span>
                            <span className="text-slate-400">{formatFileSize(item.sizeBytes)}</span>
                            <span className="text-slate-400">
                              {new Date(item.createdAtMs).toLocaleDateString('pt-BR')}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                        <button
                          type="button"
                          onClick={() => void handlePreview(item)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors inline-flex items-center gap-1 ${
                            isSelected
                              ? 'bg-brand-600 text-white'
                              : 'bg-slate-100 hover:bg-brand-100 text-slate-700 hover:text-brand-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-brand-500/20'
                          }`}
                        >
                          <i className={`fa-solid ${isSelected ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                          <span>{isSelected ? 'Fechar' : 'Ver'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyDownloadId === item.id}
                          onClick={() => void handleDownload(item)}
                          title="Baixar arquivo"
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-emerald-100 text-slate-600 hover:text-emerald-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-emerald-500/20 transition-colors disabled:opacity-50"
                        >
                          <i
                            className={`fa-solid ${
                              busyDownloadId === item.id ? 'fa-spinner fa-spin' : 'fa-download'
                            } text-xs`}
                          ></i>
                        </button>
                        <button
                          type="button"
                          disabled={busyDeleteId === item.id}
                          onClick={() => void handleDelete(item)}
                          title="Excluir anexo"
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-100 text-slate-500 hover:text-rose-600 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-rose-500/20 transition-colors disabled:opacity-50"
                        >
                          <i
                            className={`fa-solid ${
                              busyDeleteId === item.id ? 'fa-spinner fa-spin' : 'fa-trash'
                            } text-xs`}
                          ></i>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Preview Panel */}
          {previewItem && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 overflow-hidden">
              <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-white dark:bg-slate-900">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
                  Pré-visualização: {previewItem.fileName}
                </span>
                {previewBlobUrl && (
                  <button
                    type="button"
                    onClick={() => triggerBlobDownload(previewBlobUrl, previewItem.fileName)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold shrink-0 inline-flex items-center gap-1"
                  >
                    <i className="fa-solid fa-download"></i> Baixar
                  </button>
                )}
              </div>

              <div className="p-3 flex items-center justify-center min-h-[220px]">
                {isLoadingPreview ? (
                  <div className="flex flex-col items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <i className="fa-solid fa-spinner fa-spin text-xl text-brand-500"></i>
                    <span>Carregando arquivo da nuvem...</span>
                  </div>
                ) : previewBlobUrl && isImageMime(previewItem.mimeType) ? (
                  <img
                    src={previewBlobUrl}
                    alt={previewItem.fileName}
                    className="max-h-[420px] w-auto max-w-full rounded-lg border border-slate-200 dark:border-slate-700 object-contain bg-white"
                  />
                ) : previewBlobUrl && isPdfMime(previewItem.mimeType) ? (
                  <div className="w-full space-y-2">
                    <iframe
                      src={previewBlobUrl}
                      title={previewItem.fileName}
                      className="w-full h-[380px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white"
                    />
                    <p className="text-[11px] text-center text-slate-400">
                      Se o PDF não aparecer nesta tela (comum em alguns celulares), toque em{' '}
                      <strong>Baixar</strong> para abrir no leitor do aparelho.
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">Pré-visualização indisponível para este arquivo.</p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end shrink-0">
          <button
            type="button"
            onClick={() => {
              revokeCurrentBlob();
              onClose();
            }}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
