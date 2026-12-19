import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { FilePlus2, FileSignature, PenLine, Plus, Printer, RefreshCw } from 'lucide-react';
import { db, handleFirestoreError, newDocId, OperationType } from '../../lib/firebase';
import { isDirectionRole, isHRRole } from '../../lib/permissions';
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
  CONTRACT_CATEGORIES,
  DEFAULT_CONTRACT_TEMPLATE_SEEDS,
  fillTemplateVariables,
  generateAdminCode,
  isExpiringSoon,
  type AdminContractDoc,
  type ContractCategoryCode,
  type ContractSignatureDoc,
  type ContractStatusV2,
  type ContractTemplateDoc,
  type SignatureMethod,
} from '../../types/admin';
import { AdminStatusBadge, logAdminAudit, printAdminPdf } from './adminHelpers';

interface ContractsAndTemplatesTabProps {
  contracts: AdminContractDoc[];
  templates: ContractTemplateDoc[];
  signatures: ContractSignatureDoc[];
  onReload: () => Promise<void>;
}

export const ContractsAndTemplatesTab: React.FC<ContractsAndTemplatesTabProps> = ({
  contracts,
  templates,
  signatures,
  onReload,
}) => {
  const { firebaseUser, profile } = useAuth();
  const canManage = isHRRole(profile?.role);
  const canDirection = isDirectionRole(profile?.role);

  const [subTab, setSubTab] = useState<'contracts' | 'templates' | 'signatures'>('contracts');
  const [notice, setNotice] = useState<string | null>(null);

  // Contract modal
  const [ctrOpen, setCtrOpen] = useState(false);
  const [editingCtr, setEditingCtr] = useState<AdminContractDoc | null>(null);
  const [ctrForm, setCtrForm] = useState({
    categoryCode: 'A' as ContractCategoryCode,
    contractType: 'Convention',
    parties: '',
    partiesContacts: '',
    subject: '',
    professionalName: '',
    establishmentName: '',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: '',
    duration: '12 mois',
    specialConditions: '',
    annexesRef: '',
    generatedBody: '',
    templateId: '',
    status: 'brouillon' as ContractStatusV2,
    signatureStatus: 'prepare' as SignatureMethod,
  });

  // Template generator modal
  const [genOpen, setGenOpen] = useState(false);
  const [selectedTpl, setSelectedTpl] = useState<ContractTemplateDoc | null>(null);
  const [vars, setVars] = useState<Record<string, string>>({});
  const [previewText, setPreviewText] = useState('');

  // Signature modal
  const [sigOpen, setSigOpen] = useState(false);
  const [sigForm, setSigForm] = useState({
    contractId: '',
    signerName: '',
    signerRole: '',
    signerOrder: 1,
    method: 'en_attente_signature' as SignatureMethod,
    sentDate: new Date().toISOString().slice(0, 10),
    signedDate: '',
    notes: '',
    status: 'en_attente' as ContractSignatureDoc['status'],
  });

  const seedDefaultTemplates = async () => {
    if (!firebaseUser || !profile || !canDirection) return;
    try {
      for (const seed of DEFAULT_CONTRACT_TEMPLATE_SEEDS) {
        if (templates.some((t) => t.code === seed.code)) continue;
        await setDoc(doc(db, 'contract_templates', newDocId('tpl')), {
          ...seed,
          validated: false,
          lockedOriginal: true,
          version: 1,
          createdBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setNotice('Modèles de base U.E.M. ajoutés (textes indicatifs à valider avant signature).');
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'contract_templates');
    }
  };

  const openGenerator = (tpl: ContractTemplateDoc) => {
    setSelectedTpl(tpl);
    const refCode = generateAdminCode('CTR');
    const initialVars: Record<string, string> = {
      REFERENCE: refCode,
      ETABLISSEMENT: '',
      PROFESSIONNEL: '',
      PARTENAIRE: '',
      PRESTATAIRE: '',
      REPRESENTANT: '',
      POSTE: '',
      FORMATION: '',
      OBJET: '',
      DATE_DEBUT: new Date().toISOString().slice(0, 10),
      DATE_FIN: '',
      CONDITIONS: '',
    };
    setVars(initialVars);
    setPreviewText(fillTemplateVariables(tpl.bodyTemplate, initialVars));
    setGenOpen(true);
  };

  const updateVar = (k: string, v: string) => {
    const next = { ...vars, [k]: v };
    setVars(next);
    if (selectedTpl) setPreviewText(fillTemplateVariables(selectedTpl.bodyTemplate, next));
  };

  const createContractFromGenerator = async () => {
    if (!firebaseUser || !profile || !selectedTpl || !canManage) return;
    const id = newDocId('ctr');
    const refCode = vars.REFERENCE || generateAdminCode('CTR');
    try {
      await setDoc(doc(db, 'contracts', id), {
        reference: refCode,
        categoryCode: selectedTpl.categoryCode,
        contractType: selectedTpl.categoryCode === 'A' || selectedTpl.categoryCode === 'E' ? 'Convention' : 'CDD',
        professionalId: firebaseUser.uid,
        professionalName: (vars.PROFESSIONNEL || vars.PARTENAIRE || vars.PRESTATAIRE || 'À préciser').slice(0, 120),
        establishmentOwnerId: firebaseUser.uid,
        establishmentName: (vars.ETABLISSEMENT || vars.PARTENAIRE || 'U.E.M.').slice(0, 160),
        parties: `U.E.M. / ${vars.ETABLISSEMENT || vars.PROFESSIONNEL || vars.PARTENAIRE || vars.PRESTATAIRE || 'Partie'}`,
        partiesContacts: '',
        subject: (vars.OBJET || selectedTpl.title).slice(0, 200),
        startDate: (vars.DATE_DEBUT || new Date().toISOString().slice(0, 10)).slice(0, 20),
        endDate: (vars.DATE_FIN || '').slice(0, 20),
        duration: '',
        specialConditions: (vars.CONDITIONS || '').slice(0, 1500),
        generatedBody: previewText.slice(0, 8000),
        templateId: selectedTpl.id || '',
        ownerName: profile.displayName,
        ownerId: firebaseUser.uid,
        signatureStatus: 'prepare',
        status: 'brouillon',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAdminAudit({
        actorId: firebaseUser.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
        action: 'GENERATION_CONTRAT_DEPUIS_MODELE',
        targetCollection: 'contracts',
        targetId: id,
        summary: `Contrat ${refCode} généré depuis ${selectedTpl.code} (original intact).`,
      });
      setGenOpen(false);
      setNotice(`Contrat ${refCode} créé à partir du modèle (le modèle original est conservé intact).`);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `contracts/${id}`);
    }
  };

  const saveContract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !canManage) return;
    const payload = {
      categoryCode: ctrForm.categoryCode,
      contractType: ctrForm.contractType,
      parties: ctrForm.parties.trim().slice(0, 300),
      partiesContacts: ctrForm.partiesContacts.trim().slice(0, 300),
      subject: ctrForm.subject.trim().slice(0, 200),
      professionalName: (ctrForm.professionalName.trim() || '—').slice(0, 120),
      establishmentName: (ctrForm.establishmentName.trim() || '—').slice(0, 160),
      startDate: ctrForm.startDate.slice(0, 20),
      endDate: ctrForm.endDate.slice(0, 20),
      duration: ctrForm.duration.trim().slice(0, 60),
      specialConditions: ctrForm.specialConditions.trim().slice(0, 1500),
      annexesRef: ctrForm.annexesRef.trim().slice(0, 500),
      generatedBody: ctrForm.generatedBody.trim().slice(0, 8000),
      signatureStatus: ctrForm.signatureStatus,
      status: ctrForm.status,
      updatedAt: serverTimestamp(),
    };
    try {
      if (editingCtr?.id) {
        await updateDoc(doc(db, 'contracts', editingCtr.id), payload);
        setNotice(`Contrat ${editingCtr.reference} mis à jour.`);
      } else {
        const id = newDocId('ctr');
        const refCode = generateAdminCode('CTR');
        await setDoc(doc(db, 'contracts', id), {
          reference: refCode,
          professionalId: firebaseUser.uid,
          establishmentOwnerId: firebaseUser.uid,
          ownerId: firebaseUser.uid,
          ownerName: profile.displayName,
          ...payload,
          createdAt: serverTimestamp(),
        });
        setNotice(`Contrat ${refCode} créé.`);
      }
      setCtrOpen(false);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, editingCtr ? OperationType.UPDATE : OperationType.CREATE, 'contracts');
    }
  };

  const renewContract = async (c: AdminContractDoc) => {
    if (!c.id || !firebaseUser || !profile || !canManage) return;
    const refCode = generateAdminCode('CTR');
    try {
      await setDoc(doc(db, 'contracts', newDocId('ctr')), {
        reference: refCode,
        categoryCode: c.categoryCode || 'G',
        contractType: c.contractType,
        professionalId: c.professionalId || firebaseUser.uid,
        professionalName: c.professionalName || '—',
        establishmentOwnerId: c.establishmentOwnerId || firebaseUser.uid,
        establishmentName: c.establishmentName || '—',
        parties: c.parties || '',
        subject: `Renouvellement — ${c.subject || c.reference}`,
        startDate: new Date().toISOString().slice(0, 10),
        endDate: '',
        duration: c.duration || '12 mois',
        specialConditions: c.specialConditions || '',
        generatedBody: c.generatedBody || '',
        ownerId: firebaseUser.uid,
        ownerName: profile.displayName,
        signatureStatus: 'prepare',
        status: 'brouillon',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNotice(`Brouillon de renouvellement ${refCode} créé (l'ancien contrat ${c.reference} est conservé).`);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'contracts');
    }
  };

  const saveSignature = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !canManage) return;
    const ctr = contracts.find((c) => c.id === sigForm.contractId);
    if (!ctr?.id) return;
    try {
      await setDoc(doc(db, 'contract_signatures', newDocId('sig')), {
        contractId: ctr.id,
        contractRef: ctr.reference,
        contractTitle: (ctr.subject || ctr.reference).slice(0, 160),
        signerName: sigForm.signerName.trim().slice(0, 120),
        signerRole: sigForm.signerRole.trim().slice(0, 100),
        signerOrder: Math.max(1, Number(sigForm.signerOrder) || 1),
        method: sigForm.method,
        sentDate: sigForm.sentDate.slice(0, 20),
        signedDate: sigForm.signedDate.slice(0, 20),
        notes: sigForm.notes.trim().slice(0, 600),
        status: sigForm.status,
        recordedBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'contracts', ctr.id), {
        signatureStatus: sigForm.method,
        status: sigForm.status === 'signe' ? 'signe' : ctr.status === 'brouillon' ? 'en_attente_signature' : ctr.status,
        updatedAt: serverTimestamp(),
      });
      setSigOpen(false);
      setNotice(`Suivi de signature enregistré pour ${ctr.reference}.`);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'contract_signatures');
    }
  };

  const varKeys = useMemo(() => {
    if (!selectedTpl) return [];
    const matches = selectedTpl.bodyTemplate.match(/\{\{([A-Z0-9_]+)\}\}/g) || [];
    return Array.from(new Set(matches.map((m) => m.replace(/[{}]/g, ''))));
  }, [selectedTpl]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex border border-slate-200 bg-white p-1">
          <button type="button" onClick={() => setSubTab('contracts')} className={`px-3.5 py-1.5 text-xs font-semibold ${subTab === 'contracts' ? 'bg-[#2567E8] text-white' : 'text-slate-600'}`}>
            Contrats ({contracts.length})
          </button>
          <button type="button" onClick={() => setSubTab('templates')} className={`px-3.5 py-1.5 text-xs font-semibold ${subTab === 'templates' ? 'bg-[#2567E8] text-white' : 'text-slate-600'}`}>
            Modèles &amp; Générateur ({templates.length})
          </button>
          <button type="button" onClick={() => setSubTab('signatures')} className={`px-3.5 py-1.5 text-xs font-semibold ${subTab === 'signatures' ? 'bg-[#2567E8] text-white' : 'text-slate-600'}`}>
            Suivi signatures ({signatures.length})
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {subTab === 'templates' && canDirection && templates.length === 0 && (
            <button type="button" onClick={() => void seedDefaultTemplates()} className={secondaryBtnClass}>
              Charger les 6 modèles de base
            </button>
          )}
          {subTab === 'contracts' && canManage && (
            <button
              type="button"
              onClick={() => {
                setEditingCtr(null);
                setCtrForm({
                  categoryCode: 'A',
                  contractType: 'Convention',
                  parties: '',
                  partiesContacts: '',
                  subject: '',
                  professionalName: '',
                  establishmentName: '',
                  startDate: new Date().toISOString().slice(0, 10),
                  endDate: '',
                  duration: '12 mois',
                  specialConditions: '',
                  annexesRef: '',
                  generatedBody: '',
                  templateId: '',
                  status: 'brouillon',
                  signatureStatus: 'prepare',
                });
                setCtrOpen(true);
              }}
              className={primaryBtnClass}
            >
              <Plus className="h-4 w-4" />
              <span>Nouveau contrat</span>
            </button>
          )}
          {subTab === 'signatures' && canManage && (
            <button
              type="button"
              onClick={() => {
                setSigForm({
                  contractId: contracts[0]?.id || '',
                  signerName: '',
                  signerRole: '',
                  signerOrder: 1,
                  method: 'en_attente_signature',
                  sentDate: new Date().toISOString().slice(0, 10),
                  signedDate: '',
                  notes: '',
                  status: 'en_attente',
                });
                setSigOpen(true);
              }}
              className={greenBtnClass}
            >
              <PenLine className="h-4 w-4" />
              <span>Ajouter un signataire</span>
            </button>
          )}
        </div>
      </div>

      {notice && (
        <p className="border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">
          {notice}
        </p>
      )}

      {subTab === 'contracts' && (
        contracts.length === 0 ? (
          <EmptyState title="Aucun contrat enregistré" description="Créez un contrat manuellement ou générez-le depuis un modèle dans l'onglet Modèles & Générateur." />
        ) : (
          <div className="overflow-x-auto border border-slate-200 bg-white">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Réf. / Objet</th>
                  <th className="px-4 py-3">Parties</th>
                  <th className="px-4 py-3">Période</th>
                  <th className="px-4 py-3">Signature</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {contracts.map((c) => {
                  const expSoon = isExpiringSoon(c.endDate, 30);
                  return (
                    <tr key={c.id}>
                      <td className="px-4 py-3">
                        <p className="font-mono text-[11px] text-slate-500">{c.reference}{c.categoryCode ? ` · Cat. ${c.categoryCode}` : ''}</p>
                        <p className="font-medium text-slate-900">{c.subject || c.contractType}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {c.parties || `${c.establishmentName || '—'} / ${c.professionalName || '—'}`}
                      </td>
                      <td className={`px-4 py-3 font-mono text-xs ${expSoon ? 'font-bold text-[#B42318]' : 'text-slate-600'}`}>
                        {c.startDate}{c.endDate ? ` → ${c.endDate}` : ''}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {ADMIN_STATUS_LABELS[c.signatureStatus || 'prepare'] || '—'}
                      </td>
                      <td className="px-4 py-3"><AdminStatusBadge status={c.status} /></td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              printAdminPdf({
                                title: c.subject || `Contrat ${c.contractType}`,
                                reference: c.reference,
                                subtitle: `Parties : ${c.parties || `${c.establishmentName} / ${c.professionalName}`}`,
                                date: c.startDate,
                                bodyText: c.generatedBody || `Objet : ${c.subject || '—'}\nDurée : ${c.duration || '—'}\nConditions particulières :\n${c.specialConditions || '—'}`,
                              })
                            }
                            className="p-1.5 text-slate-600 hover:text-[#2567E8]"
                            title="Générer PDF / Imprimer"
                          >
                            <Printer className="h-4 w-4" />
                          </button>
                          {canManage && (
                            <button type="button" onClick={() => void renewContract(c)} className="p-1.5 text-slate-600 hover:text-[#088A26]" title="Renouveler">
                              <RefreshCw className="h-4 w-4" />
                            </button>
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
      )}

      {subTab === 'templates' && (
        templates.length === 0 ? (
          <EmptyState title="Aucun modèle contractuel chargé" description="La Direction peut charger les 6 modèles indicatifs U.E.M. (aucune clause n'est modifiée automatiquement)." />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {templates.map((t) => (
              <article key={t.id} className="border border-slate-200 bg-white p-5">
                <p className="font-mono text-[11px] text-slate-500">{t.code} · {t.categoryLabel}</p>
                <h4 className="mt-1 font-display text-sm font-semibold text-slate-900">{t.title}</h4>
                <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-xs text-slate-600">{t.bodyTemplate}</p>
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <span className="text-[11px] text-slate-500">Original protégé · v{t.version}</span>
                  <button type="button" onClick={() => openGenerator(t)} className={greenBtnClass}>
                    <FilePlus2 className="h-3.5 w-3.5" />
                    <span>Générer un document</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        )
      )}

      {subTab === 'signatures' && (
        <div className="space-y-4">
          <p className="border border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600">
            Rappel de conformité : une simple image insérée dans un document n&apos;est jamais considérée comme une signature électronique juridiquement vérifiée. Distinguez clairement le document préparé, le document imprimé et signé à la main, et la signature électronique certifiée.
          </p>
          {signatures.length === 0 ? (
            <EmptyState title="Aucun suivi de signature" description="Ajoutez les signataires pour suivre l'ordre, les dates d'envoi et les statuts." />
          ) : (
            <div className="overflow-x-auto border border-slate-200 bg-white">
              <table className="w-full min-w-[740px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Contrat</th>
                    <th className="px-4 py-3">Signataire (ordre)</th>
                    <th className="px-4 py-3">Type / Mode</th>
                    <th className="px-4 py-3">Dates</th>
                    <th className="px-4 py-3">Statut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {signatures.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-mono text-slate-500">{s.contractRef}</p>
                        <p className="font-medium text-slate-900">{s.contractTitle}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <strong>#{s.signerOrder}</strong> {s.signerName} ({s.signerRole})
                      </td>
                      <td className="px-4 py-3 text-xs">{ADMIN_STATUS_LABELS[s.method] || s.method}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">
                        Env. {s.sentDate || '—'}{s.signedDate ? ` · Signé ${s.signedDate}` : ''}
                      </td>
                      <td className="px-4 py-3"><AdminStatusBadge status={s.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Template Generator Modal */}
      <ModalDialog open={genOpen} title={`Générateur — ${selectedTpl?.title || ''}`} onClose={() => setGenOpen(false)}>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {varKeys.map((k) => (
              <Field key={k} label={k}>
                <input value={vars[k] || ''} onChange={(e) => updateVar(k, e.target.value)} className={inputClass} />
              </Field>
            ))}
          </div>
          <Field label="Aperçu modifiable avant génération (le modèle original reste intact)">
            <textarea rows={8} value={previewText} onChange={(e) => setPreviewText(e.target.value)} className={`${inputClass} font-mono text-xs`} />
          </Field>
          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() =>
                printAdminPdf({
                  title: selectedTpl?.title || 'Document U.E.M.',
                  reference: vars.REFERENCE || generateAdminCode('CTR'),
                  bodyText: previewText,
                })
              }
              className={secondaryBtnClass}
            >
              <Printer className="h-4 w-4" />
              <span>Prévisualiser PDF</span>
            </button>
            <button type="button" onClick={() => void createContractFromGenerator()} className={greenBtnClass}>
              <FileSignature className="h-4 w-4" />
              <span>Créer le contrat</span>
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Manual Contract Modal */}
      <ModalDialog open={ctrOpen} title={editingCtr ? `Modifier ${editingCtr.reference}` : 'Nouveau contrat'} onClose={() => setCtrOpen(false)}>
        <form onSubmit={saveContract} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Catégorie (A–G)" required>
              <select value={ctrForm.categoryCode} onChange={(e) => setCtrForm({ ...ctrForm, categoryCode: e.target.value as ContractCategoryCode })} className={inputClass}>
                {CONTRACT_CATEGORIES.map((c) => (
                  <option key={c.code} value={c.code}>{c.label}</option>
                ))}
              </select>
            </Field>
            <Field label="Type contractuel">
              <select value={ctrForm.contractType} onChange={(e) => setCtrForm({ ...ctrForm, contractType: e.target.value })} className={inputClass}>
                <option value="CDI">CDI</option>
                <option value="CDD">CDD</option>
                <option value="Vacation">Vacation</option>
                <option value="Remplacement">Remplacement</option>
                <option value="Convention">Convention</option>
              </select>
            </Field>
            <Field label="Objet du contrat" required>
              <input required value={ctrForm.subject} onChange={(e) => setCtrForm({ ...ctrForm, subject: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Parties concernées" required>
              <input required value={ctrForm.parties} onChange={(e) => setCtrForm({ ...ctrForm, parties: e.target.value })} placeholder="U.E.M. / Nom structure ou soignant" className={inputClass} />
            </Field>
            <Field label="Date de début" required>
              <input type="date" required value={ctrForm.startDate} onChange={(e) => setCtrForm({ ...ctrForm, startDate: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Date de fin">
              <input type="date" value={ctrForm.endDate} onChange={(e) => setCtrForm({ ...ctrForm, endDate: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Statut du contrat">
              <select value={ctrForm.status} onChange={(e) => setCtrForm({ ...ctrForm, status: e.target.value as ContractStatusV2 })} className={inputClass}>
                <option value="brouillon">Brouillon</option>
                <option value="en_revision">En révision</option>
                <option value="en_attente_signature">En attente de signature</option>
                <option value="signe">Signé</option>
                <option value="actif">Actif</option>
                <option value="suspendu">Suspendu</option>
                <option value="expire">Arrivé à expiration</option>
                <option value="resilie">Résilié</option>
                <option value="archive">Archivé</option>
              </select>
            </Field>
            <Field label="Statut de signature">
              <select value={ctrForm.signatureStatus} onChange={(e) => setCtrForm({ ...ctrForm, signatureStatus: e.target.value as SignatureMethod })} className={inputClass}>
                <option value="prepare">Document préparé</option>
                <option value="en_attente_signature">En attente de signature</option>
                <option value="imprime_signe_main">Imprimé et signé à la main</option>
                <option value="signature_electronique">Signature électronique</option>
              </select>
            </Field>
          </div>
          <Field label="Conditions particulières">
            <textarea rows={3} value={ctrForm.specialConditions} onChange={(e) => setCtrForm({ ...ctrForm, specialConditions: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setCtrOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={primaryBtnClass}>Enregistrer</button>
          </div>
        </form>
      </ModalDialog>

      {/* Signature Modal */}
      <ModalDialog open={sigOpen} title="Enregistrer un signataire" onClose={() => setSigOpen(false)}>
        <form onSubmit={saveSignature} className="space-y-4">
          <Field label="Contrat" required>
            <select required value={sigForm.contractId} onChange={(e) => setSigForm({ ...sigForm, contractId: e.target.value })} className={inputClass}>
              <option value="">— Sélectionner —</option>
              {contracts.map((c) => (
                <option key={c.id} value={c.id}>{c.reference} — {c.subject || c.contractType}</option>
              ))}
            </select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nom du signataire" required>
              <input required value={sigForm.signerName} onChange={(e) => setSigForm({ ...sigForm, signerName: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Qualité / Fonction" required>
              <input required value={sigForm.signerRole} onChange={(e) => setSigForm({ ...sigForm, signerRole: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Ordre de signature">
              <input type="number" min={1} value={sigForm.signerOrder} onChange={(e) => setSigForm({ ...sigForm, signerOrder: Number(e.target.value) })} className={inputClass} />
            </Field>
            <Field label="Mode de signature">
              <select value={sigForm.method} onChange={(e) => setSigForm({ ...sigForm, method: e.target.value as SignatureMethod })} className={inputClass}>
                <option value="prepare">Document préparé</option>
                <option value="en_attente_signature">En attente de signature</option>
                <option value="imprime_signe_main">Imprimé et signé à la main</option>
                <option value="signature_electronique">Signature électronique</option>
              </select>
            </Field>
            <Field label="Date d'envoi">
              <input type="date" value={sigForm.sentDate} onChange={(e) => setSigForm({ ...sigForm, sentDate: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Date de signature (si signée)">
              <input type="date" value={sigForm.signedDate} onChange={(e) => setSigForm({ ...sigForm, signedDate: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <Field label="Statut du signataire">
            <select value={sigForm.status} onChange={(e) => setSigForm({ ...sigForm, status: e.target.value as ContractSignatureDoc['status'] })} className={inputClass}>
              <option value="en_attente">En attente</option>
              <option value="signe">Signé</option>
              <option value="refuse">Refusé</option>
              <option value="annule">Annulé</option>
            </select>
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setSigOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={greenBtnClass}>Enregistrer</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
