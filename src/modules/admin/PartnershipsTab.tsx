import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  Activity,
  ExternalLink,
  Handshake,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Upload,
  XCircle,
} from 'lucide-react';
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
  generateAdminCode,
  isExpiringSoon,
  PARTNER_TYPES,
  type PartnerDoc,
  type PartnershipActivityDoc,
  type PartnershipAgreementDoc,
} from '../../types/admin';
import {
  AdminStatusBadge,
  logAdminAudit,
  printAdminPdf,
  sendAdminNotification,
  uploadAdminFile,
} from './adminHelpers';

interface PartnershipsTabProps {
  partners: PartnerDoc[];
  agreements: PartnershipAgreementDoc[];
  activities: PartnershipActivityDoc[];
  onReload: () => Promise<void>;
}

const isSafeUrl = (u?: string) => {
  if (!u) return false;
  try {
    const p = new URL(u);
    return p.protocol === 'https:' || p.protocol === 'http:';
  } catch {
    return false;
  }
};

export const PartnershipsTab: React.FC<PartnershipsTabProps> = ({
  partners,
  agreements,
  activities,
  onReload,
}) => {
  const { firebaseUser, profile } = useAuth();
  const canManage = isHRRole(profile?.role);
  const canDirection = isDirectionRole(profile?.role);

  const [subTab, setSubTab] = useState<'partners' | 'agreements' | 'activities'>('partners');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);

  // Partner modal
  const [prtOpen, setPrtOpen] = useState(false);
  const [editingPrt, setEditingPrt] = useState<PartnerDoc | null>(null);
  const [prtForm, setPrtForm] = useState({
    organizationName: '',
    partnerType: PARTNER_TYPES[0],
    address: '',
    phone: '',
    email: '',
    website: '',
    contactName: '',
    contactRole: '',
    collaborationDomain: '',
    firstContactDate: new Date().toISOString().slice(0, 10),
    agreementRef: '',
    commonProjects: '',
    exchangeHistory: '',
    assignedOwnerName: '',
    status: 'prospect' as PartnerDoc['status'],
  });

  // Agreement modal
  const [agrOpen, setAgrOpen] = useState(false);
  const [editingAgr, setEditingAgr] = useState<PartnershipAgreementDoc | null>(null);
  const [agrForm, setAgrForm] = useState({
    partnerId: '',
    title: '',
    commitments: '',
    objectives: '',
    responsibilities: '',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: '',
    duration: '12 mois',
    fileUrl: '',
    difficulties: '',
    status: 'brouillon' as PartnershipAgreementDoc['status'],
  });

  // Activity modal
  const [actOpen, setActOpen] = useState(false);
  const [actForm, setActForm] = useState({
    partnerId: '',
    agreementId: '',
    activityType: 'reunion' as PartnershipActivityDoc['activityType'],
    title: '',
    activityDate: new Date().toISOString().slice(0, 10),
    summary: '',
  });

  const filteredPartners = useMemo(() => {
    const q = search.trim().toLowerCase();
    return partners.filter((p) => {
      if (!q) return true;
      return [p.code, p.organizationName, p.partnerType, p.contactName, p.collaborationDomain]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [partners, search]);

  const filteredAgreements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return agreements.filter((a) => {
      if (!q) return true;
      return [a.reference, a.partnerName, a.title, a.objectives]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [agreements, search]);

  const filteredActivities = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activities.filter((a) => {
      if (!q) return true;
      return [a.partnerName, a.title, a.summary, a.activityType]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [activities, search]);

  const openCreatePartner = () => {
    setEditingPrt(null);
    setPrtForm({
      organizationName: '',
      partnerType: PARTNER_TYPES[0],
      address: '',
      phone: '',
      email: '',
      website: '',
      contactName: '',
      contactRole: '',
      collaborationDomain: '',
      firstContactDate: new Date().toISOString().slice(0, 10),
      agreementRef: '',
      commonProjects: '',
      exchangeHistory: '',
      assignedOwnerName: profile?.displayName || '',
      status: 'prospect',
    });
    setPrtOpen(true);
  };

  const openEditPartner = (p: PartnerDoc) => {
    setEditingPrt(p);
    setPrtForm({
      organizationName: p.organizationName,
      partnerType: p.partnerType,
      address: p.address || '',
      phone: p.phone || '',
      email: p.email || '',
      website: p.website || '',
      contactName: p.contactName,
      contactRole: p.contactRole || '',
      collaborationDomain: p.collaborationDomain || '',
      firstContactDate: p.firstContactDate || '',
      agreementRef: p.agreementRef || '',
      commonProjects: p.commonProjects || '',
      exchangeHistory: p.exchangeHistory || '',
      assignedOwnerName: p.assignedOwnerName || '',
      status: p.status,
    });
    setPrtOpen(true);
  };

  const savePartner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !canManage) return;
    const payload = {
      organizationName: prtForm.organizationName.trim().slice(0, 160),
      partnerType: prtForm.partnerType.slice(0, 80),
      address: prtForm.address.trim().slice(0, 200),
      phone: prtForm.phone.trim().slice(0, 40),
      email: prtForm.email.trim().slice(0, 160),
      website: prtForm.website.trim().slice(0, 200),
      contactName: prtForm.contactName.trim().slice(0, 120),
      contactRole: prtForm.contactRole.trim().slice(0, 80),
      collaborationDomain: prtForm.collaborationDomain.trim().slice(0, 160),
      firstContactDate: prtForm.firstContactDate.slice(0, 20),
      agreementRef: prtForm.agreementRef.trim().slice(0, 60),
      commonProjects: prtForm.commonProjects.trim().slice(0, 1000),
      exchangeHistory: prtForm.exchangeHistory.trim().slice(0, 1500),
      assignedOwnerName: prtForm.assignedOwnerName.trim().slice(0, 120),
      status: prtForm.status,
      updatedAt: serverTimestamp(),
    };
    try {
      if (editingPrt?.id) {
        await updateDoc(doc(db, 'partners', editingPrt.id), payload);
        await logAdminAudit({
          actorId: firebaseUser.uid,
          actorName: profile.displayName,
          actorRole: profile.role,
          action: 'MODIFICATION_PARTENAIRE',
          targetCollection: 'partners',
          targetId: editingPrt.id,
          summary: `Partenaire mis à jour : ${editingPrt.code} — ${payload.organizationName}`,
        });
        setNotice(`Fiche partenaire ${editingPrt.code} mise à jour.`);
      } else {
        const id = newDocId('prt');
        const code = generateAdminCode('PRT');
        await setDoc(doc(db, 'partners', id), {
          code,
          assignedOwnerId: firebaseUser.uid,
          createdBy: firebaseUser.uid,
          ...payload,
          createdAt: serverTimestamp(),
        });
        await logAdminAudit({
          actorId: firebaseUser.uid,
          actorName: profile.displayName,
          actorRole: profile.role,
          action: 'CREATION_PARTENAIRE',
          targetCollection: 'partners',
          targetId: id,
          summary: `Nouveau partenaire : ${code} — ${payload.organizationName}`,
        });
        await sendAdminNotification({
          recipientId: firebaseUser.uid,
          senderId: firebaseUser.uid,
          eventType: 'nouveau_partenariat',
          title: `Nouveau partenaire : ${payload.organizationName}`,
          body: `Fiche ${code} créée (${payload.partnerType}).`,
        });
        setNotice(`Partenaire ${code} enregistré.`);
      }
      setPrtOpen(false);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, editingPrt ? OperationType.UPDATE : OperationType.CREATE, 'partners');
    }
  };

  const handleAgreementUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    setUploading(true);
    setUploadMsg(null);
    const res = await uploadAdminFile(file, 'partners', firebaseUser.uid, 10);
    setUploading(false);
    if (res.url) {
      setAgrForm((prev) => ({ ...prev, fileUrl: res.url! }));
      setUploadMsg(`Pièce jointe ajoutée : ${file.name}`);
    } else if (res.error) {
      setUploadMsg(res.error);
    }
  };

  const openCreateAgreement = () => {
    setEditingAgr(null);
    setUploadMsg(null);
    setAgrForm({
      partnerId: partners[0]?.id || '',
      title: '',
      commitments: '',
      objectives: '',
      responsibilities: '',
      startDate: new Date().toISOString().slice(0, 10),
      endDate: '',
      duration: '12 mois',
      fileUrl: '',
      difficulties: '',
      status: 'brouillon',
    });
    setAgrOpen(true);
  };

  const openEditAgreement = (a: PartnershipAgreementDoc) => {
    setEditingAgr(a);
    setUploadMsg(null);
    setAgrForm({
      partnerId: a.partnerId,
      title: a.title,
      commitments: a.commitments || '',
      objectives: a.objectives || '',
      responsibilities: a.responsibilities || '',
      startDate: a.startDate,
      endDate: a.endDate || '',
      duration: a.duration || '',
      fileUrl: a.fileUrl || '',
      difficulties: a.difficulties || '',
      status: a.status,
    });
    setAgrOpen(true);
  };

  const saveAgreement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !canManage) return;
    const partner = partners.find((p) => p.id === agrForm.partnerId);
    if (!partner?.id) return;
    const payload = {
      partnerId: partner.id,
      partnerName: partner.organizationName.slice(0, 160),
      title: agrForm.title.trim().slice(0, 180),
      commitments: agrForm.commitments.trim().slice(0, 1500),
      objectives: agrForm.objectives.trim().slice(0, 1500),
      responsibilities: agrForm.responsibilities.trim().slice(0, 1500),
      startDate: agrForm.startDate.slice(0, 20),
      endDate: agrForm.endDate.slice(0, 20),
      duration: agrForm.duration.trim().slice(0, 60),
      fileUrl: agrForm.fileUrl.trim().slice(0, 600),
      difficulties: agrForm.difficulties.trim().slice(0, 1200),
      status: agrForm.status,
      updatedAt: serverTimestamp(),
    };
    try {
      if (editingAgr?.id) {
        await updateDoc(doc(db, 'partnership_agreements', editingAgr.id), payload);
        await logAdminAudit({
          actorId: firebaseUser.uid,
          actorName: profile.displayName,
          actorRole: profile.role,
          action: 'MODIFICATION_CONVENTION',
          targetCollection: 'partnership_agreements',
          targetId: editingAgr.id,
          summary: `Convention mise à jour : ${editingAgr.reference}`,
        });
        setNotice(`Convention ${editingAgr.reference} mise à jour.`);
      } else {
        const id = newDocId('cnv');
        const reference = generateAdminCode('CNV');
        await setDoc(doc(db, 'partnership_agreements', id), {
          reference,
          createdBy: firebaseUser.uid,
          ...payload,
          createdAt: serverTimestamp(),
        });
        await logAdminAudit({
          actorId: firebaseUser.uid,
          actorName: profile.displayName,
          actorRole: profile.role,
          action: 'CREATION_CONVENTION',
          targetCollection: 'partnership_agreements',
          targetId: id,
          summary: `Convention créée : ${reference} (${partner.organizationName})`,
        });
        setNotice(`Convention ${reference} créée.`);
      }
      setAgrOpen(false);
      await onReload();
    } catch (error) {
      handleFirestoreError(
        error,
        editingAgr ? OperationType.UPDATE : OperationType.CREATE,
        'partnership_agreements'
      );
    }
  };

  const renewAgreement = async (a: PartnershipAgreementDoc) => {
    if (!firebaseUser || !profile || !canManage) return;
    const reference = generateAdminCode('CNV');
    const id = newDocId('cnv');
    try {
      await setDoc(doc(db, 'partnership_agreements', id), {
        reference,
        partnerId: a.partnerId,
        partnerName: a.partnerName,
        title: `Renouvellement — ${a.title}`.slice(0, 180),
        commitments: a.commitments || '',
        objectives: a.objectives || '',
        responsibilities: a.responsibilities || '',
        startDate: new Date().toISOString().slice(0, 10),
        endDate: '',
        duration: a.duration || '12 mois',
        fileUrl: '',
        difficulties: '',
        status: 'brouillon',
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await sendAdminNotification({
        recipientId: firebaseUser.uid,
        senderId: firebaseUser.uid,
        eventType: 'convention_renouvellement',
        title: `Renouvellement initié : ${a.partnerName}`,
        body: `Nouveau brouillon ${reference} préparé (ancienne convention ${a.reference} conservée).`,
      });
      setNotice(`Brouillon de renouvellement ${reference} créé.`);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'partnership_agreements');
    }
  };

  const closeAgreement = async (a: PartnershipAgreementDoc) => {
    if (!a.id || !firebaseUser || !profile || !canDirection) return;
    try {
      await updateDoc(doc(db, 'partnership_agreements', a.id), {
        status: 'cloture',
        updatedAt: serverTimestamp(),
      });
      await logAdminAudit({
        actorId: firebaseUser.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
        action: 'CLOTURE_CONVENTION',
        targetCollection: 'partnership_agreements',
        targetId: a.id,
        summary: `Convention clôturée : ${a.reference}`,
      });
      setNotice(`Convention ${a.reference} clôturée (historique conservé).`);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `partnership_agreements/${a.id}`);
    }
  };

  const saveActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !canManage) return;
    const partner = partners.find((p) => p.id === actForm.partnerId);
    if (!partner?.id) return;
    const id = newDocId('pact');
    try {
      await setDoc(doc(db, 'partnership_activities', id), {
        agreementId: actForm.agreementId || '',
        partnerId: partner.id,
        partnerName: partner.organizationName.slice(0, 160),
        activityType: actForm.activityType,
        title: actForm.title.trim().slice(0, 160),
        activityDate: actForm.activityDate.slice(0, 20),
        summary: actForm.summary.trim().slice(0, 2000),
        recordedBy: firebaseUser.uid,
        recordedByName: profile.displayName.slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAdminAudit({
        actorId: firebaseUser.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
        action: 'SUIVI_PARTENARIAT',
        targetCollection: 'partnership_activities',
        targetId: id,
        summary: `Activité enregistrée avec ${partner.organizationName} : ${actForm.title}`,
      });
      setActOpen(false);
      setNotice('Activité / compte rendu de partenariat enregistré.');
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'partnership_activities');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setSubTab('partners')}
            className={`px-3.5 py-1.5 text-xs font-semibold ${
              subTab === 'partners' ? 'bg-[#2567E8] text-white' : 'text-slate-600'
            }`}
          >
            Partenaires ({partners.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('agreements')}
            className={`px-3.5 py-1.5 text-xs font-semibold ${
              subTab === 'agreements' ? 'bg-[#2567E8] text-white' : 'text-slate-600'
            }`}
          >
            Conventions ({agreements.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('activities')}
            className={`px-3.5 py-1.5 text-xs font-semibold ${
              subTab === 'activities' ? 'bg-[#2567E8] text-white' : 'text-slate-600'
            }`}
          >
            Activités &amp; comptes rendus ({activities.length})
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {subTab === 'partners' && canManage && (
            <button type="button" onClick={openCreatePartner} className={primaryBtnClass}>
              <Plus className="h-4 w-4" />
              <span>Nouveau partenaire</span>
            </button>
          )}
          {subTab === 'agreements' && canManage && (
            <button type="button" onClick={openCreateAgreement} disabled={partners.length === 0} className={greenBtnClass}>
              <Handshake className="h-4 w-4" />
              <span>Nouvelle convention</span>
            </button>
          )}
          {subTab === 'activities' && canManage && (
            <button
              type="button"
              disabled={partners.length === 0}
              onClick={() => {
                setActForm({
                  partnerId: partners[0]?.id || '',
                  agreementId: '',
                  activityType: 'reunion',
                  title: '',
                  activityDate: new Date().toISOString().slice(0, 10),
                  summary: '',
                });
                setActOpen(true);
              }}
              className={primaryBtnClass}
            >
              <Activity className="h-4 w-4" />
              <span>Journaliser une activité</span>
            </button>
          )}
        </div>
      </div>

      {notice && (
        <p className="border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">
          {notice}
        </p>
      )}

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher partenaire, type, convention..."
          className={`${inputClass} pl-9`}
        />
      </div>

      {subTab === 'partners' && (
        filteredPartners.length === 0 ? (
          <EmptyState
            title="Aucun partenaire enregistré"
            description="Référencez les hôpitaux, cliniques, centres de formation, universités, ONG et institutions partenaires de U.E.M."
          />
        ) : (
          <div className="overflow-x-auto border border-slate-200 bg-white">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Code / Organisation</th>
                  <th className="px-4 py-3">Catégorie</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Domaine</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredPartners.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-mono text-[11px] text-slate-500">{p.code}</p>
                      <p className="font-medium text-slate-900">{p.organizationName}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">{p.partnerType}</td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      <p>{p.contactName}</p>
                      <p className="text-slate-500">{p.phone || p.email || '—'}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{p.collaborationDomain || '—'}</td>
                    <td className="px-4 py-3"><AdminStatusBadge status={p.status} /></td>
                    <td className="px-4 py-3 text-right">
                      {canManage && (
                        <button type="button" onClick={() => openEditPartner(p)} title="Modifier" className="p-1.5 text-slate-600 hover:text-[#2567E8]">
                          <Pencil className="h-4 w-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {subTab === 'agreements' && (
        filteredAgreements.length === 0 ? (
          <EmptyState
            title="Aucune convention de partenariat"
            description="Créez d'abord une fiche partenaire puis associez-lui une convention avec ses engagements, échéances et responsabilités."
          />
        ) : (
          <div className="overflow-x-auto border border-slate-200 bg-white">
            <table className="w-full min-w-[840px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Réf. / Intitulé</th>
                  <th className="px-4 py-3">Partenaire</th>
                  <th className="px-4 py-3">Validité</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredAgreements.map((a) => {
                  const expSoon = a.status === 'actif' && isExpiringSoon(a.endDate, 30);
                  return (
                    <tr key={a.id}>
                      <td className="px-4 py-3">
                        <p className="font-mono text-[11px] text-slate-500">{a.reference}</p>
                        <p className="font-medium text-slate-900">{a.title}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">{a.partnerName}</td>
                      <td className={`px-4 py-3 font-mono text-xs ${expSoon ? 'font-bold text-[#B42318]' : 'text-slate-600'}`}>
                        {a.startDate}{a.endDate ? ` → ${a.endDate}` : ''}
                        {expSoon && <span className="ml-1 font-sans">(≤ 30 j)</span>}
                      </td>
                      <td className="px-4 py-3"><AdminStatusBadge status={a.status} /></td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {isSafeUrl(a.fileUrl) && (
                            <a href={a.fileUrl} target="_blank" rel="noopener noreferrer" title="Ouvrir la convention" className="p-1.5 text-[#2567E8] hover:bg-[#EDF4FF]">
                              <ExternalLink className="h-4 w-4" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              printAdminPdf({
                                title: a.title,
                                reference: a.reference,
                                subtitle: `Convention de partenariat — ${a.partnerName}`,
                                date: a.startDate,
                                bodyText: `Objectifs :\n${a.objectives || '—'}\n\nEngagements :\n${a.commitments || '—'}\n\nResponsabilités :\n${a.responsibilities || '—'}\n\nDifficultés relevées :\n${a.difficulties || 'Aucune'}`,
                              })
                            }
                            title="Imprimer / PDF"
                            className="p-1.5 text-slate-600 hover:text-[#2567E8]"
                          >
                            <Printer className="h-4 w-4" />
                          </button>
                          {canManage && (
                            <>
                              <button type="button" onClick={() => openEditAgreement(a)} title="Modifier" className="p-1.5 text-slate-600 hover:text-[#2567E8]">
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button type="button" onClick={() => void renewAgreement(a)} title="Renouveler" className="p-1.5 text-slate-600 hover:text-[#088A26]">
                                <RefreshCw className="h-4 w-4" />
                              </button>
                            </>
                          )}
                          {canDirection && a.status !== 'cloture' && (
                            <button type="button" onClick={() => void closeAgreement(a)} title="Clôturer" className="p-1.5 text-slate-600 hover:text-[#B42318]">
                              <XCircle className="h-4 w-4" />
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

      {subTab === 'activities' && (
        filteredActivities.length === 0 ? (
          <EmptyState
            title="Aucune activité journalisée"
            description="Consignez vos réunions, comptes rendus, suivis opérationnels et difficultés rencontrées avec chaque partenaire."
          />
        ) : (
          <div className="space-y-3">
            {filteredActivities.map((act) => (
              <article key={act.id} className="border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-mono text-[11px] uppercase text-[#2567E8]">
                    {act.activityType.replace('_', ' ')} · {act.partnerName}
                  </p>
                  <p className="font-mono text-[11px] text-slate-500">{act.activityDate} · {act.recordedByName}</p>
                </div>
                <h4 className="mt-1 text-sm font-semibold text-slate-900">{act.title}</h4>
                <p className="mt-1 whitespace-pre-wrap text-xs text-slate-600">{act.summary}</p>
              </article>
            ))}
          </div>
        )
      )}

      {/* Partner Modal */}
      <ModalDialog open={prtOpen} title={editingPrt ? `Modifier ${editingPrt.code}` : 'Nouveau partenaire institutionnel'} onClose={() => setPrtOpen(false)}>
        <form onSubmit={savePartner} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nom de l'organisation" required>
              <input required value={prtForm.organizationName} onChange={(e) => setPrtForm({ ...prtForm, organizationName: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Catégorie (11 types)" required>
              <select value={prtForm.partnerType} onChange={(e) => setPrtForm({ ...prtForm, partnerType: e.target.value })} className={inputClass}>
                {PARTNER_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </Field>
            <Field label="Personne de contact" required>
              <input required value={prtForm.contactName} onChange={(e) => setPrtForm({ ...prtForm, contactName: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Fonction du contact">
              <input value={prtForm.contactRole} onChange={(e) => setPrtForm({ ...prtForm, contactRole: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Téléphone">
              <input value={prtForm.phone} onChange={(e) => setPrtForm({ ...prtForm, phone: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Email">
              <input type="email" value={prtForm.email} onChange={(e) => setPrtForm({ ...prtForm, email: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Domaine de collaboration">
              <input value={prtForm.collaborationDomain} onChange={(e) => setPrtForm({ ...prtForm, collaborationDomain: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Statut">
              <select value={prtForm.status} onChange={(e) => setPrtForm({ ...prtForm, status: e.target.value as PartnerDoc['status'] })} className={inputClass}>
                <option value="prospect">Prospect</option>
                <option value="negociation">En négociation</option>
                <option value="actif">Actif</option>
                <option value="suspendu">Suspendu</option>
                <option value="cloture">Clôturé</option>
                <option value="archive">Archivé</option>
              </select>
            </Field>
            <Field label="Adresse">
              <input value={prtForm.address} onChange={(e) => setPrtForm({ ...prtForm, address: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Responsable interne U.E.M.">
              <input value={prtForm.assignedOwnerName} onChange={(e) => setPrtForm({ ...prtForm, assignedOwnerName: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <Field label="Projets communs / Historique des échanges">
            <textarea rows={2} value={prtForm.commonProjects} onChange={(e) => setPrtForm({ ...prtForm, commonProjects: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setPrtOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={primaryBtnClass}>Enregistrer</button>
          </div>
        </form>
      </ModalDialog>

      {/* Agreement Modal */}
      <ModalDialog open={agrOpen} title={editingAgr ? `Modifier ${editingAgr.reference}` : 'Nouvelle convention de partenariat'} onClose={() => setAgrOpen(false)}>
        <form onSubmit={saveAgreement} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Partenaire" required>
              <select required value={agrForm.partnerId} onChange={(e) => setAgrForm({ ...agrForm, partnerId: e.target.value })} className={inputClass}>
                {partners.map((p) => (
                  <option key={p.id} value={p.id}>{p.organizationName}</option>
                ))}
              </select>
            </Field>
            <Field label="Intitulé de la convention" required>
              <input required value={agrForm.title} onChange={(e) => setAgrForm({ ...agrForm, title: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Date de début" required>
              <input type="date" required value={agrForm.startDate} onChange={(e) => setAgrForm({ ...agrForm, startDate: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Date d'échéance">
              <input type="date" value={agrForm.endDate} onChange={(e) => setAgrForm({ ...agrForm, endDate: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Durée">
              <input value={agrForm.duration} onChange={(e) => setAgrForm({ ...agrForm, duration: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Statut">
              <select value={agrForm.status} onChange={(e) => setAgrForm({ ...agrForm, status: e.target.value as PartnershipAgreementDoc['status'] })} className={inputClass}>
                <option value="brouillon">Brouillon</option>
                <option value="en_revision">En révision</option>
                <option value="actif">Actif</option>
                <option value="a_renouveler">À renouveler</option>
                <option value="expire">Expiré</option>
                <option value="cloture">Clôturé</option>
                <option value="archive">Archivé</option>
              </select>
            </Field>
          </div>
          <Field label="Objectifs">
            <textarea rows={2} value={agrForm.objectives} onChange={(e) => setAgrForm({ ...agrForm, objectives: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Engagements et responsabilités">
            <textarea rows={2} value={agrForm.commitments} onChange={(e) => setAgrForm({ ...agrForm, commitments: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Difficultés rencontrées">
            <textarea rows={2} value={agrForm.difficulties} onChange={(e) => setAgrForm({ ...agrForm, difficulties: e.target.value })} className={inputClass} />
          </Field>
          <div className="border border-slate-200 bg-slate-50 p-3">
            <label className="inline-flex cursor-pointer items-center gap-1.5 border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700">
              <Upload className="h-3.5 w-3.5" />
              <span>{uploading ? 'Téléversement...' : 'Joindre la convention (Storage ≤ 10 Mo)'}</span>
              <input type="file" accept=".pdf,.png,.jpg,.jpeg,.doc,.docx" className="sr-only" onChange={(e) => void handleAgreementUpload(e)} />
            </label>
            <input value={agrForm.fileUrl} onChange={(e) => setAgrForm({ ...agrForm, fileUrl: e.target.value })} placeholder="ou lien HTTPS" className={`${inputClass} mt-2`} />
            {uploadMsg && <p className="mt-1 text-xs text-slate-600">{uploadMsg}</p>}
          </div>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setAgrOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={greenBtnClass}>Enregistrer</button>
          </div>
        </form>
      </ModalDialog>

      {/* Activity Modal */}
      <ModalDialog open={actOpen} title="Enregistrer une activité / réunion partenaire" onClose={() => setActOpen(false)}>
        <form onSubmit={saveActivity} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Partenaire" required>
              <select required value={actForm.partnerId} onChange={(e) => setActForm({ ...actForm, partnerId: e.target.value })} className={inputClass}>
                {partners.map((p) => (
                  <option key={p.id} value={p.id}>{p.organizationName}</option>
                ))}
              </select>
            </Field>
            <Field label="Type d'activité">
              <select value={actForm.activityType} onChange={(e) => setActForm({ ...actForm, activityType: e.target.value as PartnershipActivityDoc['activityType'] })} className={inputClass}>
                <option value="activite">Activité</option>
                <option value="reunion">Réunion</option>
                <option value="compte_rendu">Compte rendu</option>
                <option value="difficulte">Difficulté signalée</option>
                <option value="suivi">Suivi</option>
              </select>
            </Field>
            <Field label="Titre" required>
              <input required value={actForm.title} onChange={(e) => setActForm({ ...actForm, title: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Date" required>
              <input type="date" required value={actForm.activityDate} onChange={(e) => setActForm({ ...actForm, activityDate: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <Field label="Résumé / Compte rendu" required>
            <textarea required rows={3} value={actForm.summary} onChange={(e) => setActForm({ ...actForm, summary: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setActOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={primaryBtnClass}>Enregistrer</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
