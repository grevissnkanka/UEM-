import React, { useEffect, useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { ArrowRight, Check, Copy, Download, Menu, Smartphone, X } from 'lucide-react';
import QRCode from 'qrcode';
import { db } from '../lib/firebase';
import { isSafeHttpsUrl } from '../lib/pwa';
import { useAuth } from '../contexts/AuthContext';
import { UemLogo } from '../components/UemLogo';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { UEM_IDENTITY, type JobOfferDoc, type PublicRole, type TrainingProgramDoc } from '../types/uem';
import { PublicCertificateVerifyModal } from '../modules/training/CertificatesAndVerifyTab';

interface LandingPageProps {
  onEnterApp: (roleHint?: PublicRole) => void;
}

const SERVICES = [
  {
    index: '01',
    title: 'Recrutement et sélection',
    desc: 'Analyse des besoins en personnel soignant, présélection sur dossier, vérification des diplômes et entretiens structurés.',
    image: '/src/assets/images/medical_recruitment_interview_1797641003417.jpg',
    alt: 'Entretien de recrutement médical entre une responsable RH et un médecin',
    span: 'lg:col-span-2',
  },
  {
    index: '02',
    title: 'Placement et affectation',
    desc: 'Mise en relation contractuelle entre professionnels de santé qualifiés et établissements partenaires à Kinshasa et en province.',
    image: '/src/assets/images/hospital_facility_kinshasa_1797641002127.jpg',
    alt: 'Accueil moderne d’un établissement de soins partenaire',
    span: 'lg:col-span-1',
  },
  {
    index: '03',
    title: 'Formation continue',
    desc: 'Sessions pratiques de renforcement des capacités cliniques, éthiques et managériales pour les équipes en exercice.',
    image: '/src/assets/images/training_medical_seminar_1797641002067.jpg',
    alt: 'Atelier pratique de formation médicale continue',
    span: 'lg:col-span-1',
  },
  {
    index: '04',
    title: 'Orientation et stages',
    desc: 'Encadrement des étudiants en sciences de la santé, placement en stage hospitalier, suivi des évaluations et attestations.',
    image: null,
    alt: '',
    span: 'lg:col-span-1',
  },
  {
    index: '05',
    title: 'Partenariats et suivi RH',
    desc: 'Conventions avec les structures sanitaires, demandes de remplacement urgent, gestion des contrats et évaluation continue.',
    image: null,
    alt: '',
    span: 'lg:col-span-1',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({ onEnterApp }) => {
  const { brand, profile } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [offers, setOffers] = useState<JobOfferDoc[]>([]);
  const [trainings, setTrainings] = useState<TrainingProgramDoc[]>([]);
  const [loadingPublic, setLoadingPublic] = useState(true);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSent, setContactSent] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [verifyCode, setVerifyCode] = useState('');
  const [appQrDataUrl, setAppQrDataUrl] = useState('');

  useEffect(() => {
    const appUrl = typeof window !== 'undefined' ? window.location.origin : '';
    if (!appUrl) return;
    QRCode.toDataURL(appUrl, { width: 168, margin: 1, color: { dark: '#0f172a', light: '#ffffff' } })
      .then((url) => setAppQrDataUrl(url))
      .catch(() => setAppQrDataUrl(''));
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const v = params.get('verify');
    if (v) {
      setVerifyCode(v);
      setVerifyOpen(true);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function loadPublic() {
      try {
        const [offersSnap, trainingsSnap, trainingsV2Snap] = await Promise.all([
          getDocs(query(collection(db, 'jobOffers'), where('status', '==', 'published'), limit(6))),
          getDocs(query(collection(db, 'trainingPrograms'), where('status', '==', 'published'), limit(6))),
          getDocs(query(collection(db, 'training_programs'), where('status', '==', 'publie'), limit(6))),
        ]);
        if (!active) return;
        setOffers(offersSnap.docs.map((d) => ({ id: d.id, ...(d.data() as JobOfferDoc) })));
        const legacyT = trainingsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as TrainingProgramDoc) }));
        const v2T = trainingsV2Snap.docs.map((d) => {
          const data = d.data() as {
            title?: string;
            domainName?: string;
            startDate?: string;
            duration?: string;
            location?: string;
          };
          return {
            id: d.id,
            createdBy: '',
            title: data.title || '',
            category: data.domainName || 'Formation',
            startDate: data.startDate || '',
            duration: data.duration || '',
            location: data.location || 'Kinshasa',
            status: 'published' as const,
          };
        });
        setTrainings([...v2T, ...legacyT].slice(0, 6));
      } catch {
        if (!active) return;
        setOffers([]);
        setTrainings([]);
      } finally {
        if (active) setLoadingPublic(false);
      }
    }
    void loadPublic();
    return () => {
      active = false;
    };
  }, []);

  const copyText = (label: string, value: string) => {
    navigator.clipboard?.writeText(value).then(() => {
      setCopiedField(label);
      window.setTimeout(() => setCopiedField(null), 1800);
    });
  };

  const handleContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim() || !contactEmail.trim() || !contactMessage.trim()) return;
    setContactSent(true);
  };

  const ctaLabel = profile ? 'Ouvrir mon tableau' : 'Espace membre';
  const safeApkUrl = isSafeHttpsUrl(brand.androidApkUrl) ? brand.androidApkUrl!.trim() : '';

  return (
    <div className="min-h-screen bg-[#F6F9FC] text-slate-900">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <a
            href="#accueil"
            aria-label="U.E.M. — Unité d'Emploi Médical"
            className="flex shrink-0 items-center whitespace-nowrap"
          >
            <UemLogo logoDataUrl={brand.logoDataUrl} height={42} />
          </a>

          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 md:flex">
            <a href="#services" className="shrink-0 whitespace-nowrap transition-colors hover:text-[#2567E8]">
              Services
            </a>
            <a href="#offres" className="shrink-0 whitespace-nowrap transition-colors hover:text-[#2567E8]">
              Offres
            </a>
            <a href="#formations" className="shrink-0 whitespace-nowrap transition-colors hover:text-[#2567E8]">
              Formations
            </a>
            <a href="#apropos" className="shrink-0 whitespace-nowrap transition-colors hover:text-[#2567E8]">
              À propos
            </a>
            <a href="#telecharger" className="shrink-0 whitespace-nowrap transition-colors hover:text-[#088A26]">
              Android
            </a>
            <a href="#contact" className="shrink-0 whitespace-nowrap transition-colors hover:text-[#2567E8]">
              Contact
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-3">
            <button
              type="button"
              onClick={() => onEnterApp()}
              className="shrink-0 whitespace-nowrap bg-[#2567E8] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1A4EC2]"
            >
              {ctaLabel}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Menu"
              className="p-2 text-slate-700 md:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-4 md:hidden">
            <div className="flex flex-col gap-3 text-sm font-medium text-slate-700">
              <a href="#services" onClick={() => setMobileMenuOpen(false)}>Services</a>
              <a href="#offres" onClick={() => setMobileMenuOpen(false)}>Offres</a>
              <a href="#formations" onClick={() => setMobileMenuOpen(false)}>Formations</a>
              <a href="#apropos" onClick={() => setMobileMenuOpen(false)}>À propos</a>
              <a href="#telecharger" onClick={() => setMobileMenuOpen(false)} className="text-[#088A26]">Télécharger (Android)</a>
              <a href="#contact" onClick={() => setMobileMenuOpen(false)}>Contact</a>
            </div>
          </div>
        )}
      </header>

      {/* Hero Split */}
      <section id="accueil" className="border-b border-slate-200 bg-white">
        <div className="mx-auto grid max-w-7xl items-stretch gap-8 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:px-8 lg:py-20">
          <div className="flex flex-col justify-center lg:col-span-6">
            <p className="text-sm font-medium text-[#088A26]">
              Kinshasa, République démocratique du Congo
            </p>
            <h1
              className="mt-4 font-display font-bold leading-[1.1] tracking-tight text-slate-900"
              style={{ fontSize: 'clamp(2.25rem, 4vw, 3.4rem)', textWrap: 'balance' }}
            >
              Unité d&apos;Emploi Médical
            </h1>
            <p className="mt-4 text-lg font-medium text-[#2567E8]">
              « {brand.slogan || UEM_IDENTITY.slogan} »
            </p>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600">
              Plateforme numérique centralisée de recrutement, placement professionnel, formation
              continue et gestion des ressources humaines dédiée aux professionnels de santé,
              établissements de soins et étudiants en RDC.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onEnterApp('professionnel')}
                className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap bg-[#2567E8] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1A4EC2]"
              >
                <span>S&apos;inscrire comme professionnel</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onEnterApp('etablissement')}
                className="inline-flex shrink-0 items-center whitespace-nowrap bg-[#088A26] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#066E1E]"
              >
                Enregistrer un établissement
              </button>
              <button
                type="button"
                onClick={() => onEnterApp('etablissement')}
                className="inline-flex shrink-0 items-center whitespace-nowrap border border-slate-300 bg-white px-5 py-3 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50"
              >
                Soumettre une demande de recrutement
              </button>
              <PWAInstallButton />
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[300px] overflow-hidden border border-slate-200 bg-slate-100">
              <img
                src="/src/assets/images/hero_medical_team_1797641002467.jpg"
                alt="Équipe de professionnels de santé congolais en concertation dans un établissement moderne"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover object-center lg:h-full"
              />
            </div>
          </div>
        </div>

        {/* Full-width 4-column institutional strip below hero split */}
        <div className="border-t border-slate-200 bg-[#F6F9FC]">
          <div className="mx-auto grid max-w-7xl grid-cols-2 divide-x divide-y divide-slate-200 sm:grid-cols-4 sm:divide-y-0">
            <div className="px-6 py-5">
              <p className="text-xs font-medium text-slate-500">Offres publiées</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                {loadingPublic ? '—' : offers.length}
              </p>
            </div>
            <div className="px-6 py-5">
              <p className="text-xs font-medium text-slate-500">Formations actives</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                {loadingPublic ? '—' : trainings.length}
              </p>
            </div>
            <div className="px-6 py-5">
              <p className="text-xs font-medium text-slate-500">Rôles sécurisés (RBAC)</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#2567E8]">11</p>
            </div>
            <div className="px-6 py-5">
              <p className="text-xs font-medium text-slate-500">Modules connectés</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#088A26]">23</p>
            </div>
          </div>
        </div>
      </section>

      {/* Services Bento Grid */}
      <section id="services" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
        <div className="max-w-2xl">
          <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900">
            Nos activités au service du secteur médical
          </h2>
          <p className="mt-3 text-base text-slate-600">
            Une organisation rigoureuse qui relie les compétences locales aux besoins réels des
            hôpitaux, cliniques et centres de santé.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-3">
          {SERVICES.map((service) => (
            <article
              key={service.index}
              className={`flex flex-col border border-slate-200 bg-white ${service.span}`}
            >
              {service.image && (
                <div className="aspect-[16/9] overflow-hidden border-b border-slate-200 bg-slate-100 lg:aspect-[16/10]">
                  <img
                    src={service.image}
                    alt={service.alt}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </div>
              )}
              <div className="flex flex-1 flex-col p-6">
                <p className="font-mono text-xs font-medium text-[#088A26]">{service.index}.</p>
                <h3 className="mt-2 font-display text-xl font-semibold text-slate-900">
                  {service.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{service.desc}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Live Public Job Offers */}
      <section id="offres" className="border-y border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900">
                Offres d&apos;emploi médicales publiées
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Opportunités réelles enregistrées directement dans la base de données U.E.M.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onEnterApp('professionnel')}
              className="shrink-0 whitespace-nowrap border border-[#2567E8] px-4 py-2 text-sm font-medium text-[#2567E8] transition-colors hover:bg-[#EDF4FF]"
            >
              Déposer une candidature
            </button>
          </div>

          <div className="mt-8">
            {loadingPublic ? (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-36 animate-pulse border border-slate-200 bg-slate-50" />
                ))}
              </div>
            ) : offers.length === 0 ? (
              <div className="border border-dashed border-slate-300 bg-[#F6F9FC] p-10 text-center">
                <p className="font-display text-base font-semibold text-slate-900">
                  Aucune offre publiée pour le moment
                </p>
                <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
                  Les établissements partenaires et l&apos;équipe RH publient leurs besoins en
                  personnel directement depuis leur espace connecté.
                </p>
                <button
                  type="button"
                  onClick={() => onEnterApp('etablissement')}
                  className="mt-5 bg-[#2567E8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1A4EC2]"
                >
                  Publier ou créer mon profil
                </button>
              </div>
            ) : (
              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {offers.filter((o) => !o.archived).map((offer) => (
                  <article key={offer.id} className="flex flex-col border border-slate-200 bg-white p-6">
                    <p className="text-xs text-slate-500">
                      <span>{offer.specialty}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{offer.contractType}</span>
                      {offer.deadlineDate && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono tabular-nums">Limite {offer.deadlineDate}</span>
                        </>
                      )}
                    </p>
                    <h3 className="mt-2 font-display text-lg font-semibold text-slate-900">
                      {offer.title}
                    </h3>
                    <p className="mt-1 text-sm font-medium text-[#2567E8]">
                      {offer.hideEstablishmentName ? 'Établissement partenaire U.E.M.' : offer.establishmentName}
                    </p>
                    <p className="mt-2 text-xs text-slate-600">
                      {offer.location}
                      {offer.workingConditions ? ` · ${offer.workingConditions}` : ''}
                    </p>
                    {offer.description && (
                      <p className="mt-3 line-clamp-2 text-sm text-slate-600">{offer.description}</p>
                    )}
                    <button
                      type="button"
                      onClick={() => onEnterApp('professionnel')}
                      className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-[#088A26] hover:underline"
                    >
                      <span>Postuler via mon espace</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Live Public Trainings */}
      <section id="formations" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900">
              Formation continue et renforcement
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Sessions publiées par l&apos;équipe pédagogique U.E.M. pour les soignants et stagiaires.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setVerifyOpen(true)}
              className="shrink-0 whitespace-nowrap border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              Vérifier une attestation
            </button>
            <button
              type="button"
              onClick={() => onEnterApp('professionnel')}
              className="shrink-0 whitespace-nowrap border border-[#088A26] px-4 py-2 text-sm font-medium text-[#088A26] transition-colors hover:bg-[#E8FCEC]"
            >
              S&apos;inscrire à une session
            </button>
          </div>
        </div>

        <div className="mt-8">
          {loadingPublic ? (
            <div className="h-32 animate-pulse border border-slate-200 bg-white" />
          ) : trainings.length === 0 ? (
            <div className="border border-dashed border-slate-300 bg-white p-10 text-center">
              <p className="font-display text-base font-semibold text-slate-900">
                Calendrier de formation en cours de publication
              </p>
              <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
                Connectez-vous pour consulter les prochaines sessions ou demander une formation
                dédiée à votre établissement de soins.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 bg-white">
              {trainings.map((t) => (
                <div
                  key={t.id}
                  className="flex flex-col gap-3 p-6 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="text-xs text-slate-500">
                      <span>{t.category}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono tabular-nums">{t.startDate}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{t.duration}</span>
                    </p>
                    <h3 className="mt-1 font-display text-lg font-semibold text-slate-900">
                      {t.title}
                    </h3>
                    {t.location && <p className="mt-0.5 text-sm text-slate-600">{t.location}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() => onEnterApp('professionnel')}
                    className="shrink-0 whitespace-nowrap bg-[#088A26] px-4 py-2 text-sm font-medium text-white hover:bg-[#066E1E]"
                  >
                    Demander l&apos;inscription
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* About & Governance */}
      <section id="apropos" className="border-y border-slate-200 bg-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:px-8 lg:py-20">
          <div className="lg:col-span-7">
            <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900">
              À propos de U.E.M.
            </h2>
            <p className="mt-4 text-base leading-relaxed text-slate-600">
              Fondée à Kinshasa par <strong className="font-semibold text-slate-900">{UEM_IDENTITY.founder}</strong>,
              l&apos;Unité d&apos;Emploi Médical (U.E.M.) est une entreprise sociale dédiée à la
              structuration de l&apos;emploi médical en République démocratique du Congo. Nous
              accompagnons durablement les soignants, les établissements sanitaires et les jeunes
              diplômés vers une meilleure valorisation des compétences locales.
            </p>
            <div className="mt-8 grid gap-6 border-t border-slate-200 pt-6 sm:grid-cols-3">
              <div>
                <p className="text-xs font-medium text-slate-500">Espace Professionnel</p>
                <p className="mt-1 text-sm text-slate-700">
                  CV numérique, diplômes vérifiés, candidatures et historique des placements.
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Espace Établissement</p>
                <p className="mt-1 text-sm text-slate-700">
                  Publication des besoins, remplacements urgents, suivi RH et formations.
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Espace Étudiant</p>
                <p className="mt-1 text-sm text-slate-700">
                  Profil académique, demandes de stages, évaluations et attestations.
                </p>
              </div>
            </div>
          </div>

          <div className="border border-slate-200 bg-[#F6F9FC] p-6 lg:col-span-5">
            <h3 className="font-display text-lg font-semibold text-slate-900">
              Architecture de gouvernance &amp; sécurité
            </h3>
            <ul className="mt-4 space-y-3 text-sm text-slate-700">
              <li className="border-b border-slate-200 pb-2">
                Séparation stricte des 11 rôles RBAC (Direction générale, Direction administrative, RH, Recrutement, Formation, Finance, Agent administratif, Professionnel, Établissement, Étudiant et Administrateur général).
              </li>
              <li className="border-b border-slate-200 pb-2">
                Confidentialité financière : les contributions et écritures comptables sont réservées à la direction et à la finance.
              </li>
              <li className="border-b border-slate-200 pb-2">
                Protection des données personnelles (PII) et journalisation immuable des opérations sensibles.
              </li>
              <li>
                Accessible sur Android (application installable PWA), tablette et ordinateur.
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* Android / Mobile App Install Section */}
      <section id="telecharger" className="border-b border-slate-200 bg-[#EDF4FF]">
        <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:px-8 lg:py-16">
          <div className="lg:col-span-7">
            <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#088A26]">
              <Smartphone className="h-4 w-4" aria-hidden="true" />
              <span>Application mobile gratuite</span>
            </p>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900">
              Installer U.E.M. sur Android
            </h2>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-700">
              Téléchargez gratuitement l&apos;application web installable (PWA) directement sur votre
              téléphone Android depuis Google Chrome — sans compte Play Store ni fichier APK externe.
              Retrouvez l&apos;icône officielle U.E.M. sur votre écran d&apos;accueil avec un accès rapide
              aux offres, formations, contrats et messages.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              {safeApkUrl && (
                <a
                  href={safeApkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  download
                  className="inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap bg-[#2567E8] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1A4EC2]"
                >
                  <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Télécharger le fichier APK (Android)</span>
                </a>
              )}
              <PWAInstallButton variant="primary" label="Installer l'application Android" />
              <button
                type="button"
                onClick={() => copyText('appUrl', typeof window !== 'undefined' ? window.location.origin : '')}
                className="inline-flex items-center gap-2 border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50"
              >
                {copiedField === 'appUrl' ? (
                  <Check className="h-4 w-4 text-[#088A26]" aria-hidden="true" />
                ) : (
                  <Copy className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{copiedField === 'appUrl' ? 'Lien copié' : 'Copier le lien Android'}</span>
              </button>
            </div>
            <p className="mt-3 text-xs text-slate-600">
              {safeApkUrl
                ? "Téléchargez directement l'APK officiel ou installez l'application en un clic depuis Google Chrome. Compatible iPhone (Safari) et ordinateur."
                : "Sur la version en ligne (HTTPS), le bouton déclenche directement l'installation dans Google Chrome. Compatible également avec iPhone (Safari : Partager → Sur l'écran d'accueil) et ordinateur."}
            </p>
          </div>

          <div className="border border-slate-200 bg-white p-6 lg:col-span-5">
            <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
              {appQrDataUrl && (
                <div className="shrink-0 border border-slate-200 bg-white p-2">
                  <img
                    src={appQrDataUrl}
                    alt="Code QR pour ouvrir et installer U.E.M. sur Android"
                    className="h-32 w-32"
                  />
                </div>
              )}
              <div className="text-sm text-slate-700">
                <p className="font-display font-semibold text-slate-900">
                  Installation rapide (3 étapes)
                </p>
                <ol className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-600">
                  <li>1. Scannez ce code QR ou ouvrez le lien dans <strong>Chrome</strong>.</li>
                  <li>2. Appuyez sur le menu <strong>⋮</strong> en haut à droite.</li>
                  <li>3. Touchez <strong>« Installer l&apos;application »</strong> puis confirmez.</li>
                </ol>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Contact */}
      <section id="contact" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
        <div className="grid gap-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900">
              Contacter l&apos;équipe U.E.M.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              Pour un partenariat institutionnel, un recrutement urgent ou une orientation de stage,
              nos équipes à Kinshasa sont à votre écoute.
            </p>
            <div className="mt-6 space-y-4 border-t border-slate-200 pt-6 text-sm">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-slate-500">Adresse électronique</p>
                  <p className="font-medium text-slate-900">{brand.email || UEM_IDENTITY.email}</p>
                </div>
                <button
                  type="button"
                  onClick={() => copyText('email', brand.email || UEM_IDENTITY.email)}
                  className="inline-flex items-center gap-1 border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {copiedField === 'email' ? <Check className="h-3.5 w-3.5 text-[#088A26]" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedField === 'email' ? 'Copié' : 'Copier'}</span>
                </button>
              </div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-slate-500">Téléphone</p>
                  <p className="font-mono font-medium tabular-nums text-slate-900">{brand.phone || UEM_IDENTITY.phone}</p>
                </div>
                <button
                  type="button"
                  onClick={() => copyText('phone', brand.phone || UEM_IDENTITY.phone)}
                  className="inline-flex items-center gap-1 border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {copiedField === 'phone' ? <Check className="h-3.5 w-3.5 text-[#088A26]" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedField === 'phone' ? 'Copié' : 'Copier'}</span>
                </button>
              </div>
              <div>
                <p className="text-xs text-slate-500">Localisation</p>
                <p className="font-medium text-slate-900">{brand.city || UEM_IDENTITY.location}</p>
              </div>
            </div>
          </div>

          <div className="border border-slate-200 bg-white p-6 lg:col-span-7">
            {contactSent ? (
              <div className="py-8 text-center">
                <p className="font-display text-lg font-semibold text-[#088A26]">
                  Message préparé pour U.E.M.
                </p>
                <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
                  Vous pouvez ouvrir votre messagerie pour envoyer ce message ou vous connecter à
                  votre espace membre afin d&apos;utiliser la messagerie interne suivie.
                </p>
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  <a
                    href={`mailto:${brand.email || UEM_IDENTITY.email}?subject=${encodeURIComponent(
                      contactSubject || `Contact U.E.M. — ${contactName}`
                    )}&body=${encodeURIComponent(
                      `De : ${contactName} (${contactEmail})\n\n${contactMessage}`
                    )}`}
                    className="bg-[#2567E8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1A4EC2]"
                  >
                    Envoyer par e-mail
                  </a>
                  <button
                    type="button"
                    onClick={() => onEnterApp()}
                    className="border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
                  >
                    Messagerie interne
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setContactSent(false);
                      setContactMessage('');
                    }}
                    className="px-4 py-2 text-sm text-slate-600 hover:text-slate-900"
                  >
                    Modifier
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleContactSubmit} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-700">Nom complet *</span>
                    <input
                      type="text"
                      required
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      placeholder="Votre nom"
                      className="w-full border border-slate-300 px-3 py-2 text-sm focus:border-[#2567E8] focus:outline-none focus:ring-2 focus:ring-[#2567E8]/20"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-700">E-mail *</span>
                    <input
                      type="email"
                      required
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="vous@exemple.com"
                      className="w-full border border-slate-300 px-3 py-2 text-sm focus:border-[#2567E8] focus:outline-none focus:ring-2 focus:ring-[#2567E8]/20"
                    />
                  </label>
                </div>
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-700">Objet</span>
                  <input
                    type="text"
                    value={contactSubject}
                    onChange={(e) => setContactSubject(e.target.value)}
                    placeholder="Recrutement, formation, partenariat, stage..."
                    className="w-full border border-slate-300 px-3 py-2 text-sm focus:border-[#2567E8] focus:outline-none focus:ring-2 focus:ring-[#2567E8]/20"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-700">Message *</span>
                  <textarea
                    required
                    rows={4}
                    value={contactMessage}
                    onChange={(e) => setContactMessage(e.target.value)}
                    placeholder="Décrivez votre besoin..."
                    className="w-full border border-slate-300 px-3 py-2 text-sm focus:border-[#2567E8] focus:outline-none focus:ring-2 focus:ring-[#2567E8]/20"
                  />
                </label>
                <button
                  type="submit"
                  className="bg-[#2567E8] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1A4EC2]"
                >
                  Préparer l&apos;envoi
                </button>
              </form>
            )}
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-8 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
            <UemLogo logoDataUrl={brand.logoDataUrl} height={40} />
            <p className="text-xs text-slate-500">
              © {new Date().getFullYear()} · Kinshasa, RDC · Fondateur : {UEM_IDENTITY.founder}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <a href="#services" className="hover:text-[#2567E8]">Services</a>
            <a href="#offres" className="hover:text-[#2567E8]">Offres</a>
            <a href="#formations" className="hover:text-[#2567E8]">Formations</a>
            <a href="#telecharger" className="hover:text-[#088A26]">Android</a>
            <a href="#contact" className="hover:text-[#2567E8]">Contact</a>
          </div>
        </div>
      </footer>
      <PublicCertificateVerifyModal
        open={verifyOpen}
        initialCode={verifyCode}
        onClose={() => setVerifyOpen(false)}
      />
    </div>
  );
};
