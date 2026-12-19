import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Archive, ArchiveRestore, ExternalLink, Pencil, Plus, Printer, Search, Upload } from 'lucide-react';
import { db, formatTimestamp, handleFirestoreError, newDocId, OperationType } from '../../lib/firebase';
import { isDirectionRole, isFinanceRole, isHRRole } from '../../lib/permissions';
import { useAuth } from '../../contexts/AuthContext';
import {
  EmptyState,
  Field,
  greenBtnClass,
  inputClass,
  ModalDialog,
  primaryBtnClass,
  secondaryBtnClass,
} from '../../components/ui/DataPrimitives';
import {
  ADMIN_STATUS_LABELS,
  DEFAULT_DOCUMENT_CATEGORIES,
  generateAdminCode,
  isExpiringSoon,
  type AdminDocStatus,
  type AdministrativeDocumentDoc,
  type ConfidentialityLevel,
  type DocumentArchiveDoc,
  type DocumentCategoryDoc,
} from '../../types/admin';
import { AdminStatusBadge, logAdminAudit, printAdminPdf, uploadAdminFile } from './adminHelpers';

interface DocumentsAndArchivesTabProps {
  documents: AdministrativeDocumentDoc[];
  categories: DocumentCategoryDoc[];
  archives: DocumentArchiveDoc[];
  onReload: () => Promise<void>;
}

export const DocumentsAndArchivesTab: React.FC<DocumentsAndArchivesTabProps> = ({
  documents,
  categories,
  archives,
  onReload,
}) => {
  const { firebaseUser, profile } = useAuth();
  const canManage = isHRRole(profile?.role) || isFinanceRole(profile?.role);
  const canDirection = isDirectionRole(profile?.role);
  const canFinance = isFinanceRole(profile?.role);

  const [subTab, setSubTab] = useState<'library' | 'archives'>('library');
  const [search, setSearch] = useState('');
  const [filterCat, setFilterCat] = useState('');
  const [filterConf, setFilterConf] = useState('');
  const [archiveYear, setArchiveYear] = useState('');
  const [archiveService, setArchiveService] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AdministrativeDocumentDoc | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: '',
    category: DEFAULT_DOCUMENT_CATEGORIES[0],
    description: '',
    creationDate: new Date().toISOString().slice(0, 10),
    receivedDate: '',
    service: 'Coordination administrative',
    partnerName: '',
    professionalName: '',
    establishmentName: '',
    fileUrl: '',
    fileName: '',
    confidentiality: 'interne' as ConfidentialityLevel,
    expirationDate: '',
    incomplete: false,
    status: 'valide' as AdminDocStatus,
    editReason: '',
  });

  const [catOpen, setCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');

  const allCategories = useMemo(() => {
    const s = new Set<string>(DEFAULT_DOCUMENT_CATEGORIES);
    categories.forEach((c) => s.add(c.name));
    return Array.from(s);
  }, [categories]);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents.filter((d) => {
      if (d.archived) return false;
      if (filterCat && d.category !== filterCat) return false;
      if (filterConf && d.confidentiality !== filterConf) return false;
      if (!q) return true;
      return [d.reference, d.title, d.category, d.partnerName, d.professionalName, d.establishmentName, d.authorName, d.service]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [documents, search, filterCat, filterConf]);

  const filteredArchives = useMemo(() => {
    const q = search.trim().toLowerCase();
    return archives.filter((a) => {
      if (archiveYear && a.year !== archiveYear) return false;
      if (archiveService && a.service !== archiveService) return false;
      if (filterCat && a.category !== filterCat) return false;
      if (filterConf && a.confidentiality !== filterConf) return false;
      if (!q) return true;
      return [a.reference, a.title, a.category, a.partnerName, a.professionalName, a.contractType]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [archives, search, archiveYear, archiveService, filterCat, filterConf]);

  const openCreate = () => {
    setEditing(null);
    setUploadMsg(null);
    setForm({
      title: '',
      category: DEFAULT_DOCUMENT_CATEGORIES[0],
      description: '',
      creationDate: new Date().toISOString().slice(0, 10),
      receivedDate: '',
      service: 'Coordination administrative',
      partnerName: '',
      professionalName: '',
      establishmentName: '',
      fileUrl: '',
      fileName: '',
      confidentiality: 'interne',
      expirationDate: '',
      incomplete: false,
      status: 'brouillon',
      editReason: '',
    });
    setModalOpen(true);
  };

  const openEdit = (d: AdministrativeDocumentDoc) => {
    setEditing(d);
    setUploadMsg(null);
    setForm({
      title: d.title,
      category: d.category,
      description: d.description || '',
      creationDate: d.creationDate,
      receivedDate: d.receivedDate || '',
      service: d.service || '',
      partnerName: d.partnerName || '',
      professionalName: d.professionalName || '',
      establishmentName: d.establishmentName || '',
      fileUrl: d.fileUrl || '',
      fileName: d.fileName || '',
      confidentiality: d.confidentiality,
      expirationDate: d.expirationDate || '',
      incomplete: Boolean(d.incomplete),
      status: d.status,
      editReason: '',
    });
    setModalOpen(true);
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    setUploading(true);
    setUploadMsg(null);
    const res = await uploadAdminFile(file, 'admin_documents', firebaseUser.uid, 10);
    setUploading(false);
    if (res.url) {
      setForm((prev) => ({
        ...prev,
        title: prev.title || file.name.replace(/\.[^.]+$/, ''),
        fileUrl: res.url!,
        fileName: file.name,
      }));
      setUploadMsg(`Fichier téléversé : ${file.name}`);
    } else if (res.error) {
      setUploadMsg(res.error);
    }
  };

  const saveDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !canManage) return;
    const isFinCat = form.category === 'Documents financiers confidentiels';
    const effectiveConf: ConfidentialityLevel =
      isFinCat && !canFinance ? 'direction_strict' : form.confidentiality;

    try {
      if (editing?.id) {
        const nextVersion = (editing.version || 1) + 1;
        const histLine = `[v${nextVersion} · ${new Date().toISOString().slice(0, 10)} · ${profile.displayName}] ${form.editReason || 'Mise à jour'}`;
        await updateDoc(doc(db, 'administrative_documents', editing.id), {
          title: form.title.trim().slice(0, 160),
          category: form.category,
          description: form.description.trim().slice(0, 1500),
          creationDate: form.creationDate.slice(0, 20),
          receivedDate: form.receivedDate.slice(0, 20),
          service: form.service.trim().slice(0, 100),
          partnerName: form.partnerName.trim().slice(0, 140),
          professionalName: form.professionalName.trim().slice(0, 120),
          establishmentName: form.establishmentName.trim().slice(0, 160),
          fileUrl: form.fileUrl.trim().slice(0, 600),
          fileName: form.fileName.trim().slice(0, 160),
          confidentiality: effectiveConf,
          expirationDate: form.expirationDate.slice(0, 20),
          incomplete: form.incomplete,
          version: nextVersion,
          modificationHistory: `${editing.modificationHistory ? `${editing.modificationHistory}\n` : ''}${histLine}`.slice(-2500),
          status: form.status,
          updatedAt: serverTimestamp(),
        });
        await logAdminAudit({
          actorId: firebaseUser.uid,
          actorName: profile.displayName,
          actorRole: profile.role,
          action: 'MODIFICATION_DOCUMENT_ADMIN',
          targetCollection: 'administrative_documents',
          targetId: editing.id,
          summary: `${editing.reference} mis à jour (v${nextVersion})`,
        });
        setNotice(`Document ${editing.reference} mis à jour (v${nextVersion}).`);
      } else {
        const id = newDocId('adoc');
        const reference = generateAdminCode('DOC');
        await setDoc(doc(db, 'administrative_documents', id), {
          reference,
          title: form.title.trim().slice(0, 160),
          category: form.category,
          description: form.description.trim().slice(0, 1500),
          creationDate: form.creationDate.slice(0, 20),
          receivedDate: form.receivedDate.slice(0, 20),
          authorId: firebaseUser.uid,
          authorName: profile.displayName.slice(0, 120),
          service: form.service.trim().slice(0, 100),
          partnerName: form.partnerName.trim().slice(0, 140),
          professionalName: form.professionalName.trim().slice(0, 120),
          establishmentName: form.establishmentName.trim().slice(0, 160),
          fileUrl: form.fileUrl.trim().slice(0, 600),
          fileName: form.fileName.trim().slice(0, 160),
          confidentiality: effectiveConf,
          expirationDate: form.expirationDate.slice(0, 20),
          version: 1,
          modificationHistory: `[v1 · ${new Date().toISOString().slice(0, 10)} · ${profile.displayName}] Création`,
          incomplete: form.incomplete,
          archived: false,
          status: form.status,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await logAdminAudit({
          actorId: firebaseUser.uid,
          actorName: profile.displayName,
          actorRole: profile.role,
          action: 'CREATION_DOCUMENT_ADMIN',
          targetCollection: 'administrative_documents',
          targetId: id,
          summary: `Document créé : ${reference} — ${form.title}`,
        });
        setNotice(`Document officiel enregistré (${reference}).`);
      }
      setModalOpen(false);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, editing ? OperationType.UPDATE : OperationType.CREATE, 'administrative_documents');
    }
  };

  const archiveDocument = async (d: AdministrativeDocumentDoc) => {
    if (!d.id || !firebaseUser || !profile || !canManage) return;
    try {
      await updateDoc(doc(db, 'administrative_documents', d.id), {
        archived: true,
        status: 'archive',
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'document_archives', newDocId('arc')), {
        sourceCollection: 'administrative_documents',
        sourceId: d.id,
        reference: d.reference,
        title: d.title,
        category: d.category,
        year: (d.creationDate || String(new Date().getFullYear())).slice(0, 4),
        service: d.service || '',
        partnerName: d.partnerName || '',
        professionalName: d.professionalName || '',
        establishmentName: d.establishmentName || '',
        contractType: '',
        confidentiality: d.confidentiality,
        snapshotSummary: d.description || d.title,
        fileUrl: d.fileUrl || '',
        version: d.version || 1,
        archivedBy: firebaseUser.uid,
        archivedByName: profile.displayName,
        archivedAt: serverTimestamp(),
      });
      await logAdminAudit({
        actorId: firebaseUser.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
        action: 'ARCHIVAGE_DOCUMENT',
        targetCollection: 'administrative_documents',
        targetId: d.id,
        summary: `Archivé : ${d.reference} — ${d.title}`,
      });
      setNotice(`Document ${d.reference} archivé (version conservée dans document_archives).`);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `administrative_documents/${d.id}`);
    }
  };

  const restoreArchive = async (a: DocumentArchiveDoc) => {
    if (!canDirection || a.sourceCollection !== 'administrative_documents') return;
    try {
      await updateDoc(doc(db, 'administrative_documents', a.sourceId), {
        archived: false,
        status: 'valide',
        updatedAt: serverTimestamp(),
      });
      setNotice(`Document ${a.reference} restauré dans la bibliothèque active.`);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `administrative_documents/${a.sourceId}`);
    }
  };

  const addCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !canDirection || !newCatName.trim()) return;
    try {
      await setDoc(doc(db, 'document_categories', newDocId('dcat')), {
        name: newCatName.trim().slice(0, 100),
        description: '',
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNewCatName('');
      setCatOpen(false);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'document_categories');
    }
  };

  const isSafeUrl = (u?: string) => {
    if (!u) return false;
    try {
      const p = new URL(u);
      return p.protocol === 'https:' || p.protocol === 'http:';
    } catch {
      return false;
    }
  };

  const availableYears = Array.from(new Set(archives.map((a) => a.year))).sort().reverse();
  const availableServices = Array.from(new Set(archives.map((a) => a.service).filter(Boolean))) as string[];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setSubTab('library')}
            className={`px-4 py-1.5 text-xs font-semibold ${
              subTab === 'library' ? 'bg-[#2567E8] text-white' : 'text-slate-600'
            }`}
          >
            Documents officiels ({documents.filter((d) => !d.archived).length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('archives')}
            className={`px-4 py-1.5 text-xs font-semibold ${
              subTab === 'archives' ? 'bg-[#2567E8] text-white' : 'text-slate-600'
            }`}
          >
            Archives électroniques ({archives.length})
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {canDirection && (
            <button type="button" onClick={() => setCatOpen(true)} className={secondaryBtnClass}>
              Catégories
            </button>
          )}
          {canManage && (
            <button type="button" onClick={openCreate} className={primaryBtnClass}>
              <Plus className="h-4 w-4" />
              <span>Nouveau document</span>
            </button>
          )}
        </div>
      </div>

      {notice && (
        <p className="border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">
          {notice}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher par référence, titre, partenaire, service..."
            className={`${inputClass} pl-9`}
          />
        </div>
        <select value={filterCat} onChange={(e) => setFilterCat(e.target.value)} className={`${inputClass} w-52`} aria-label="Filtrer par catégorie">
          <option value="">Toutes catégories</option>
          {allCategories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select value={filterConf} onChange={(e) => setFilterConf(e.target.value)} className={`${inputClass} w-44`} aria-label="Confidentialité">
          <option value="">Toute confidentialité</option>
          <option value="public_interne">Public interne</option>
          <option value="interne">Interne</option>
          <option value="confidentiel">Confidentiel</option>
          <option value="direction_strict">Direction strict</option>
        </select>
        {subTab === 'archives' && (
          <>
            <select value={archiveYear} onChange={(e) => setArchiveYear(e.target.value)} className={`${inputClass} w-28`} aria-label="Année">
              <option value="">Année</option>
              {availableYears.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
            <select value={archiveService} onChange={(e) => setArchiveService(e.target.value)} className={`${inputClass} w-44`} aria-label="Service">
              <option value="">Tous services</option>
              {availableServices.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </>
        )}
      </div>

      {subTab === 'library' ? (
        filteredDocs.length === 0 ? (
          <EmptyState
            title="Aucun document officiel"
            description="Centralisez les statuts, règlements, lettres officielles, procès-verbaux, décisions et rapports U.E.M."
          />
        ) : (
          <div className="overflow-x-auto border border-slate-200 bg-white">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Réf. / Titre</th>
                  <th className="px-4 py-3">Catégorie / Service</th>
                  <th className="px-4 py-3">Confidentialité</th>
                  <th className="px-4 py-3">Échéance</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredDocs.map((d) => {
                  const expSoon = isExpiringSoon(d.expirationDate, 30);
                  return (
                    <tr key={d.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-mono text-[11px] text-slate-500">
                          {d.reference} · v{d.version || 1}
                          {d.incomplete && <span className="ml-2 font-sans font-semibold text-[#B42318]">Incomplet</span>}
                        </p>
                        <p className="font-medium text-slate-900">{d.title}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        <p>{d.category}</p>
                        <p className="text-slate-500">{d.service || '—'}</p>
                      </td>
                      <td className="px-4 py-3">
                        <AdminStatusBadge status={d.confidentiality} />
                      </td>
                      <td className={`px-4 py-3 font-mono text-xs ${expSoon ? 'font-bold text-[#B42318]' : 'text-slate-600'}`}>
                        {d.expirationDate || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <AdminStatusBadge status={d.status} />
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {isSafeUrl(d.fileUrl) && (
                            <a href={d.fileUrl} target="_blank" rel="noopener noreferrer" title="Ouvrir fichier" className="p-1.5 text-[#2567E8] hover:bg-[#EDF4FF]">
                              <ExternalLink className="h-4 w-4" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              printAdminPdf({
                                title: d.title,
                                reference: d.reference,
                                subtitle: `${d.category} · ${ADMIN_STATUS_LABELS[d.confidentiality]}`,
                                date: d.creationDate,
                                bodyText: `${d.description || ''}\n\nService : ${d.service || '—'}\nResponsable : ${d.authorName}\nHistorique :\n${d.modificationHistory || '—'}`,
                              })
                            }
                            title="Imprimer / PDF"
                            className="p-1.5 text-slate-600 hover:text-[#2567E8]"
                          >
                            <Printer className="h-4 w-4" />
                          </button>
                          {canManage && (
                            <>
                              <button type="button" onClick={() => openEdit(d)} title="Modifier" className="p-1.5 text-slate-600 hover:text-[#2567E8]">
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button type="button" onClick={() => void archiveDocument(d)} title="Archiver" className="p-1.5 text-slate-600 hover:text-[#088A26]">
                                <Archive className="h-4 w-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : filteredArchives.length === 0 ? (
        <EmptyState
          title="Aucune archive correspondante"
          description="Les documents, contrats et courriers archivés conservent leur historique ici sans suppression définitive."
        />
      ) : (
        <div className="overflow-x-auto border border-slate-200 bg-white">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Réf. / Titre</th>
                <th className="px-4 py-3">Année / Catégorie</th>
                <th className="px-4 py-3">Service</th>
                <th className="px-4 py-3">Archivé le</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredArchives.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-3">
                    <p className="font-mono text-[11px] text-slate-500">{a.reference} · v{a.version}</p>
                    <p className="font-medium text-slate-900">{a.title}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">{a.year} · {a.category}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">{a.service || '—'}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-500">
                    {formatTimestamp(a.archivedAt)} ({a.archivedByName})
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      {isSafeUrl(a.fileUrl) && (
                        <a href={a.fileUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-[#2567E8] hover:underline">
                          Consulter
                        </a>
                      )}
                      {canDirection && a.sourceCollection === 'administrative_documents' && (
                        <button
                          type="button"
                          onClick={() => void restoreArchive(a)}
                          className="inline-flex items-center gap-1 border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50"
                        >
                          <ArchiveRestore className="h-3.5 w-3.5 text-[#088A26]" />
                          <span>Restaurer</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ModalDialog open={modalOpen} title={editing ? `Modifier ${editing.reference}` : 'Enregistrer un document officiel'} onClose={() => setModalOpen(false)}>
        <form onSubmit={saveDocument} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Titre du document" required>
              <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Catégorie" required>
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputClass}>
                {allCategories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label="Date de création" required>
              <input type="date" required value={form.creationDate} onChange={(e) => setForm({ ...form, creationDate: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Date de réception (si applicable)">
              <input type="date" value={form.receivedDate} onChange={(e) => setForm({ ...form, receivedDate: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Confidentialité" required>
              <select value={form.confidentiality} onChange={(e) => setForm({ ...form, confidentiality: e.target.value as ConfidentialityLevel })} className={inputClass}>
                <option value="public_interne">Public interne</option>
                <option value="interne">Interne</option>
                <option value="confidentiel">Confidentiel</option>
                <option value="direction_strict">Direction strictement confidentiel</option>
              </select>
            </Field>
            <Field label="Statut">
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as AdminDocStatus })} className={inputClass}>
                <option value="brouillon">Brouillon</option>
                <option value="en_revision">En révision</option>
                <option value="valide">Validé</option>
                <option value="actif">Actif</option>
                <option value="expire">Expiré</option>
              </select>
            </Field>
            <Field label="Service">
              <input value={form.service} onChange={(e) => setForm({ ...form, service: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Date d'expiration (si applicable)">
              <input type="date" value={form.expirationDate} onChange={(e) => setForm({ ...form, expirationDate: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Partenaire lié">
              <input value={form.partnerName} onChange={(e) => setForm({ ...form, partnerName: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Professionnel / Établissement lié">
              <input value={form.professionalName} onChange={(e) => setForm({ ...form, professionalName: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <div className="border border-slate-200 bg-slate-50 p-3">
            <label className="inline-flex cursor-pointer items-center gap-1.5 border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700">
              <Upload className="h-3.5 w-3.5" />
              <span>{uploading ? 'Téléversement...' : 'Joindre un fichier (Firebase Storage)'}</span>
              <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx" className="sr-only" onChange={(e) => void handleUpload(e)} />
            </label>
            <input value={form.fileUrl} onChange={(e) => setForm({ ...form, fileUrl: e.target.value })} placeholder="ou lien HTTPS / référence de classement" className={`${inputClass} mt-2`} />
            {uploadMsg && <p className="mt-1 text-xs text-slate-600">{uploadMsg}</p>}
          </div>
          <Field label="Description">
            <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputClass} />
          </Field>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" checked={form.incomplete} onChange={(e) => setForm({ ...form, incomplete: e.target.checked })} className="h-4 w-4 accent-[#B42318]" />
            <span>Signaler comme dossier incomplet (alerte sur le tableau de bord)</span>
          </label>
          {editing && (
            <Field label="Motif de la modification (historique des versions)">
              <input value={form.editReason} onChange={(e) => setForm({ ...form, editReason: e.target.value })} className={inputClass} />
            </Field>
          )}
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={greenBtnClass}>Enregistrer</button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog open={catOpen} title="Ajouter une catégorie documentaire" onClose={() => setCatOpen(false)}>
        <form onSubmit={addCategory} className="space-y-4">
          <Field label="Nom de la catégorie" required>
            <input required value={newCatName} onChange={(e) => setNewCatName(e.target.value)} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setCatOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={primaryBtnClass}>Ajouter</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
