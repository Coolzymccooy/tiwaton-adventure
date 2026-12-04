
import React, { useState, useEffect } from 'react';
import { StorageService } from '../services/storage';
import { FamilyProfile } from '../types';
import { signInWithEmailAndPassword, createUserWithEmailAndPassword, sendEmailVerification, updatePassword } from 'firebase/auth';
import { auth, db } from '../services/firebase';
import { collection, getDocs } from 'firebase/firestore';
import {
    ShieldCheck, Plus, Smile, KeyRound, ChevronLeft
} from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';
import { InfoTip } from '../components/InfoTip';
import { PaginatedItems } from '../components/PaginatedItems';

interface LoginProps {
    onLogin: (profile: FamilyProfile) => void;
    onBackToLanding?: () => void;
    initialViewMode?: ViewMode;
}

export type ViewMode = 'SETUP_ADMIN' | 'RECOVERY_INFO' | 'SETUP_CHILD' | 'USER_GRID' | 'VERIFY_ACCOUNT' | 'FORGOT_FLOW' | 'SIGN_IN_ENTRY';

const Login: React.FC<LoginProps> = ({ onLogin, onBackToLanding, initialViewMode }) => {
    const { locale, t } = useI18n();
    const de = locale === 'de';
    const [viewMode, setViewMode] = useState<ViewMode>(initialViewMode || 'SIGN_IN_ENTRY');
    const [profiles, setProfiles] = useState<FamilyProfile[]>([]);
    const [selectedProfile, setSelectedProfile] = useState<FamilyProfile | null>(null);
    const [authInput, setAuthInput] = useState('');
    const [loginIdentifier, setLoginIdentifier] = useState('');
    const [classCode, setClassCode] = useState('');
    const [error, setError] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    // Setup Form State
    const [adminName, setAdminName] = useState('');
    const [adminEmail, setAdminEmail] = useState('');
    const [adminPin, setAdminPin] = useState('');
    const [recoveryKey, setRecoveryKey] = useState('');

    const [name, setChildName] = useState('');
    const [childAge, setChildAge] = useState('');
    const [childPass, setChildPass] = useState('');

    // Forgot Flow State
    const [resetInput, setResetInput] = useState('');
    const [resetStep, setResetStep] = useState<'CHOICE' | 'VERIFY' | 'NEW_CREDS'>('CHOICE');

    // Email Verification State
    const [verificationCode, setVerificationCode] = useState('');
    const [inputVerificationCode, setInputVerificationCode] = useState('');

    // Role Setup State
    const [setupRole, setSetupRole] = useState<'PARENT' | 'TEACHER'>('PARENT');

    useEffect(() => {
        const init = async () => {
            const stored = StorageService.getProfiles();
            setProfiles(stored);

            // If we have no local profiles but have a firebase user, sync now
            if (stored.length === 0 && auth.currentUser) {
                const synced = await StorageService.syncFromFirestore(auth.currentUser.uid);
                setProfiles(synced);
            }

            if (initialViewMode) {
                setViewMode(initialViewMode);
            } else if (StorageService.hasProfiles()) {
                // If we have profiles, default to grid
                setViewMode('USER_GRID');
            } else if (!auth.currentUser) {
                // Completely new device/session
                setViewMode('SIGN_IN_ENTRY');
            }
        };
        init();
    }, [initialViewMode]);

    // Re-fetch when entering Grid to catch background syncs from App.tsx
    useEffect(() => {
        if (viewMode === 'USER_GRID') {
            setProfiles(StorageService.getProfiles());
        }
    }, [viewMode]);

    // ... (in component implementation below ...)


    const withTimeout = async <T,>(task: Promise<T>, timeoutMs = 12000): Promise<T> => {
        return await Promise.race([
            task,
            new Promise<T>((_, reject) => {
                setTimeout(() => reject(new Error('timeout')), timeoutMs);
            })
        ]);
    };

    const handleGlobalSignIn = async () => {
        if (!loginIdentifier || !authInput) {
            setError(t('login.errorMissingCredentials'));
            return;
        }

        try {
            setIsSubmitting(true);
            // Assume it's an email/password Teacher/Parent login first
            if (loginIdentifier.includes('@')) {
                // Pad 4-digit PINs to 6 chars to match the forced signup logic
                const passwordToUse = authInput.length === 4 ? authInput.padEnd(6, '0') : authInput;
                const userCredential = await withTimeout(signInWithEmailAndPassword(auth, loginIdentifier, passwordToUse));
                const uid = userCredential.user.uid;

                // Enforce email verification — block unverified accounts
                if (!userCredential.user.emailVerified) {
                    setAdminEmail(loginIdentifier);
                    // Re-send verification email in case the old one expired
                    try { await sendEmailVerification(userCredential.user); } catch (_e) { /* ignore */ }
                    setViewMode('VERIFY_ACCOUNT');
                    return;
                }

                StorageService.setTenantContext(uid);
                const loadedProfiles = await withTimeout(StorageService.syncFromFirestore(uid));

                setProfiles(loadedProfiles);
                setViewMode('USER_GRID');
                setError('');
            } else {
                // It's a student login. They don't have emails, they just pick their profile from USER_GRID
                // For a real production app we'd need a specific class-code sign-in flow here
                // that doesn't rely entirely on email. But based on the existing UI, kids select their
                // profile from the grid AFTER the teacher/parent logs in.

                // If they are trying to log in directly via the prompt without an email, 
                // we'll check if we currently have loaded profiles (e.g., from an active session).
                // profiles should be an array, but we add a defensive check just in case.
                const match = (profiles || []).find(p => p.name.toLowerCase() === loginIdentifier.toLowerCase());
                if (match) {
                    if ((match.password || '').toLowerCase() === authInput.toLowerCase()) {
                        onLogin(match);
                    } else {
                        setError('Incorrect password');
                    }
                } else {
                    const globalProfile = await withTimeout(
                        StorageService.findChildGlobal(loginIdentifier, authInput, classCode || undefined)
                    );
                    if (globalProfile) {
                        onLogin(globalProfile);
                    } else {
                        setError('Child profile not found. Check the name and secret, then try again.');
                    }
                }
            }
        } catch (err: any) {
            console.error("Login err", err);
            let userMsg = t('login.errorAccountNotFound');
            if (err.code === 'auth/invalid-credential' || err.code === 'auth/wrong-password') {
                userMsg = t('login.errorIncorrect');
            } else if (err.code === 'auth/too-many-requests') {
                userMsg = "Too many failed attempts. Please try again later.";
            } else if (err.code === 'permission-denied') {
                userMsg = "Access denied. Your profile might still be setting up.";
            } else if (err.message === 'rate_limited') {
                userMsg = 'Too many wrong tries. Ask a grown-up, or try again in 15 minutes.';
            } else if (err.message === 'timeout') {
                userMsg = 'Login is taking too long. Please try again.';
            }
            setError(userMsg);
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleAdminSetup = async () => {
        if (!adminName || !adminEmail || adminPin.length < 4) {
            setError(t('login.errorAllFields'));
            return;
        }

        try {
            setError('');

            // 1. Create the Auth User
            const paddedPass = adminPin.padEnd(6, '0');
            const userCreds = await createUserWithEmailAndPassword(auth, adminEmail, paddedPass);
            const uid = userCreds.user.uid;

            // 2. Create Profile Document
            const p = setupRole === 'TEACHER'
                ? await StorageService.createTeacherProfile(uid, adminName, adminEmail, adminPin)
                : await StorageService.createParentProfile(uid, adminName, adminEmail, adminPin);

            setRecoveryKey(p.recoveryKey || '');
            setProfiles(StorageService.getProfiles());

            // 3. Send Verification Email
            await sendEmailVerification(userCreds.user);
            setViewMode('VERIFY_ACCOUNT');
        } catch (err: any) {
            console.error("Signup err", err);
            setError(err.message || "Failed to create account");
        }
    };

    const handleCheckVerification = async () => {
        try {
            setError('');
            if (auth.currentUser) {
                await auth.currentUser.reload();
                if (auth.currentUser.emailVerified) {
                    // Re-fetch profiles to ensure we have the recovery key
                    const uid = auth.currentUser.uid;
                    StorageService.setTenantContext(uid);
                    const membersSnap = await getDocs(collection(db, `tenants/${uid}/members`));
                    const childrenSnap = await getDocs(collection(db, `tenants/${uid}/children`));

                    const loadedProfiles: FamilyProfile[] = [
                        ...membersSnap.docs.map(d => d.data() as FamilyProfile),
                        ...childrenSnap.docs.map(d => d.data() as FamilyProfile)
                    ];

                    StorageService.setCachedProfiles(loadedProfiles);
                    setProfiles(loadedProfiles);

                    const admin = loadedProfiles.find(p => p.id === uid);
                    if (admin?.recoveryKey) setRecoveryKey(admin.recoveryKey);

                    setViewMode('RECOVERY_INFO');
                } else {
                    setError('Email not yet verified. Please check your inbox and click the link.');
                }
            } else {
                setError('Authentication error. Please try logging in again.');
            }
        } catch (err: any) {
            console.error("Verification err", err);
            setError(err.message || "Failed to check verification status");
        }
    };



    const handleChildSetup = async (finish = false) => {
        if (!name || !childPass) {
            setError(t('login.errorChildFields'));
            return;
        }
        try {
            const newChild = await StorageService.createChildProfile(name, parseInt(childAge) || 6, childPass);
            setProfiles(StorageService.getProfiles());
            setChildName(''); setChildAge(''); setChildPass('');
            if (finish) setViewMode('USER_GRID');
        } catch (err: any) {
            setError(err.message || 'Failed to create child');
        }
    };

    const handleResetVerify = () => {
        const admin = profiles.find(p => p.mode === 'PARENT' || p.mode === 'TEACHER');
        if (!admin) {
            setError(t('login.errorResetNoAdmin'));
            return;
        }

        const normalizedInput = resetInput.trim().toLowerCase();
        const isAdminEmail = admin.email && normalizedInput === admin.email.toLowerCase();
        const isAdminKey = admin.recoveryKey && normalizedInput === admin.recoveryKey.toLowerCase();
        const isAdminPin = normalizedInput === admin.pin;

        if (isAdminEmail || isAdminKey || isAdminPin) {
            setResetStep('NEW_CREDS');
            setResetInput('');
            setError('');
        } else {
            setError(t('login.errorResetFailed'));
        }
    };

    const handleSaveNewCreds = async () => {
        if (!resetInput) {
            setError(t('login.errorEnterPin'));
            return;
        }
        const admin = profiles.find(p => p.mode === 'PARENT' || p.mode === 'TEACHER');
        if (!admin) return;

        StorageService.updateProfile({ ...admin, pin: resetInput });

        // Also update Firebase Auth password so the new PIN works for cross-browser login
        if (auth.currentUser) {
          try {
            const paddedNewPin = resetInput.padEnd(6, '0');
            await updatePassword(auth.currentUser, paddedNewPin);
          } catch (e) {
            console.warn('Could not update Firebase Auth password:', e);
          }
        }

        alert(t('login.alertPinSaved'));
        setViewMode('SIGN_IN_ENTRY');
        setResetStep('CHOICE');
        setResetInput('');
    };

    const backButton = (onClick?: () => void) => (
        <button type="button" className="adventure-link adventure-auth-back" onClick={onClick}>
            <ChevronLeft size={18} aria-hidden="true" />{de ? 'Zurück' : 'Back'}
        </button>
    );
    const errorMessage = error && <p className="adventure-error" role="alert">{error}</p>;

    if (viewMode === 'SIGN_IN_ENTRY') return (
        <div className="adventure-auth">
            <div className="adventure-auth-card expedition-card">
                {backButton(onBackToLanding)}
                <h1>{t('login.signInTitle')}</h1>
                <form onSubmit={event => { event.preventDefault(); void handleGlobalSignIn(); }}>
                    <label>
                        {de ? 'E-Mail oder Name' : 'Email or name'}
                        <input name="username" autoComplete="username" value={loginIdentifier}
                            onChange={e => setLoginIdentifier(e.target.value)} required />
                    </label>
                    <label>
                        {de ? 'PIN oder Kennwort' : 'PIN or secret word'}
                        <input name="password" type="password" autoComplete="current-password" value={authInput}
                            onChange={e => setAuthInput(e.target.value)} required />
                    </label>
                    <label>
                        {de ? 'Klassencode (optional)' : 'Class code (optional)'}
                        <input name="class-code" value={classCode} onChange={e => setClassCode(e.target.value)} />
                    </label>
                    {errorMessage}
                    <button type="submit" className="adventure-button adventure-button-primary"
                        disabled={!loginIdentifier || !authInput || isSubmitting}>
                        {isSubmitting ? (de ? 'Anmeldung läuft…' : 'Signing in…') : t('login.signInTitle')}
                    </button>
                </form>
                <div className="adventure-auth-links">
                    <button type="button" className="adventure-link" onClick={() => { setError(''); setViewMode('SETUP_ADMIN'); }}>
                        {de ? 'Konto erstellen' : 'Create account'}
                    </button>
                    <button type="button" className="adventure-link" onClick={() => { setResetStep('CHOICE'); setViewMode('FORGOT_FLOW'); setError(''); setResetInput(''); }}>
                        {de ? 'Zugang wiederherstellen' : 'Recover access'}
                    </button>
                </div>
            </div>
        </div>
    );

    if (viewMode === 'SETUP_ADMIN') return (
        <div className="adventure-auth">
            <div className="adventure-auth-card expedition-card">
                {backButton(onBackToLanding)}
                <div className="adventure-brand-mark"><ShieldCheck size={23} aria-hidden="true" /></div>
                <h1>{de ? 'Konto erstellen' : 'Create account'}</h1>
                <div className="adventure-segments" role="group" aria-label={de ? 'Kontotyp' : 'Account type'}>
                    <button type="button" className="adventure-button" aria-pressed={setupRole === 'PARENT'} onClick={() => setSetupRole('PARENT')}>
                        {de ? 'Familie' : 'Family'}
                    </button>
                    <button type="button" className="adventure-button" aria-pressed={setupRole === 'TEACHER'} onClick={() => setSetupRole('TEACHER')}>
                        {de ? 'Schule' : 'School'}
                    </button>
                </div>
                <form onSubmit={event => { event.preventDefault(); void handleAdminSetup(); }}>
                    <label>{de ? 'Name' : 'Your name'}
                        <input autoComplete="name" value={adminName} onChange={e => setAdminName(e.target.value)} required />
                    </label>
                    <label>{de ? 'E-Mail' : 'Email'}
                        <input type="email" autoComplete="email" value={adminEmail} onChange={e => setAdminEmail(e.target.value)} required />
                    </label>
                    <label>{de ? '4-stellige PIN' : '4-digit PIN'}
                        <input type="password" autoComplete="new-password" inputMode="numeric" maxLength={4} value={adminPin} onChange={e => setAdminPin(e.target.value)} required />
                    </label>
                    {errorMessage}
                    <button type="submit" className="adventure-button adventure-button-primary">{de ? 'Konto erstellen' : 'Create account'}</button>
                </form>
            </div>
        </div>
    );

    if (viewMode === 'RECOVERY_INFO') return (
        <div className="adventure-auth">
            <div className="adventure-auth-card expedition-card">
                <div className="adventure-brand-mark"><KeyRound size={23} aria-hidden="true" /></div>
                <div className="adventure-auth-title-row">
                    <h1>{de ? 'Wiederherstellungsschlüssel' : 'Recovery key'}</h1>
                    <InfoTip label="the recovery key">{t('login.recoverySubtitle')}</InfoTip>
                </div>
                <code className="adventure-recovery-key">{recoveryKey}</code>
                <button type="button" className="adventure-button adventure-button-primary" onClick={() => setViewMode('SETUP_CHILD')}>
                    {de ? 'Gespeichert, weiter' : 'Saved, continue'}
                </button>
            </div>
        </div>
    );

    if (viewMode === 'VERIFY_ACCOUNT') return (
        <div className="adventure-auth">
            <div className="adventure-auth-card expedition-card">
                {backButton(() => setViewMode('SIGN_IN_ENTRY'))}
                <div className="adventure-brand-mark"><ShieldCheck size={23} aria-hidden="true" /></div>
                <div className="adventure-auth-title-row">
                    <h1>{de ? 'E-Mail bestätigen' : 'Verify email'}</h1>
                    <InfoTip label="email verification">{de ? 'Öffne den Bestätigungslink in deiner E-Mail.' : 'Open the verification link in your inbox, then check again here.'}</InfoTip>
                </div>
                <div className="adventure-auth-fields">
                    <p className="adventure-verification-email">{adminEmail}</p>
                    {errorMessage}
                    <button type="button" className="adventure-button adventure-button-primary" onClick={handleCheckVerification}>
                        {de ? 'Bestätigung prüfen' : 'Check verification'}
                    </button>
                </div>
            </div>
        </div>
    );

    if (viewMode === 'SETUP_CHILD') return (
        <div className="adventure-auth">
            <div className="adventure-auth-card expedition-card">
                {backButton(() => setViewMode('USER_GRID'))}
                <div className="adventure-brand-mark"><Smile size={23} aria-hidden="true" /></div>
                <h1>{de ? 'Profil hinzufügen' : 'Add a profile'}</h1>
                <div className="adventure-auth-fields">
                    <label>{t('login.namePlaceholder')}
                        <input value={name} onChange={e => setChildName(e.target.value)} />
                    </label>
                    <label>{t('login.childAgePlaceholder')}
                        <input type="number" inputMode="numeric" value={childAge} onChange={e => setChildAge(e.target.value)} />
                    </label>
                    <label>{t('login.childPassPlaceholder')}
                        <input value={childPass} onChange={e => setChildPass(e.target.value)} />
                    </label>
                    {errorMessage}
                    <button type="button" className="adventure-button adventure-button-primary" onClick={() => handleChildSetup(false)}>
                        {de ? 'Speichern und weiteres Profil' : 'Save and add another'}
                    </button>
                    <button type="button" className="adventure-button" onClick={() => handleChildSetup(true)}>
                        {de ? 'Speichern und abschließen' : 'Save and finish'}
                    </button>
                </div>
            </div>
        </div>
    );

    if (viewMode === 'USER_GRID') return (
        <div className="adventure-auth">
            <section className="adventure-auth-card expedition-card adventure-profile-picker">
                {backButton(() => setViewMode('SIGN_IN_ENTRY'))}
                <h1>{de ? 'Profil auswählen' : 'Choose a profile'}</h1>
                <PaginatedItems items={profiles} pageSize={6} label={de ? 'Profile' : 'Profiles'}>
                    {page => <div className="adventure-card-grid">
                        {page.map(profile => (
                            <button type="button" className="adventure-destination" key={profile.id} onClick={() => onLogin(profile)}>
                                <span className="adventure-destination-icon" aria-hidden="true">{profile.avatar}</span>
                                <strong>{profile.name}</strong>
                            </button>
                        ))}
                    </div>}
                </PaginatedItems>
                <button type="button" className="adventure-button mt-4" onClick={() => setViewMode('SETUP_CHILD')}>
                    <Plus size={18} aria-hidden="true" />{de ? 'Profil hinzufügen' : 'Add a profile'}
                </button>
            </section>
        </div>
    );

    if (viewMode === 'FORGOT_FLOW') return (
        <div className="adventure-auth">
            <div className="adventure-auth-card expedition-card">
                {backButton(() => { setError(''); setViewMode('SIGN_IN_ENTRY'); })}
                <div className="adventure-brand-mark"><KeyRound size={23} aria-hidden="true" /></div>
                <div className="adventure-auth-title-row">
                    <h1>{de ? 'Zugang wiederherstellen' : 'Recover access'}</h1>
                    <InfoTip label="access recovery">{t('login.forgotSubtitle')}</InfoTip>
                </div>
                <div className="adventure-auth-fields">
                    {resetStep === 'CHOICE' && (
                        <button type="button" className="adventure-button adventure-button-primary" onClick={() => setResetStep('VERIFY')}>
                            {de ? 'Weiter' : 'Continue'}
                        </button>
                    )}
                    {resetStep === 'VERIFY' && (
                        <>
                            <label>{t('login.forgotVerifyPlaceholder')}
                                <input value={resetInput} onChange={e => setResetInput(e.target.value)} />
                            </label>
                            {errorMessage}
                            <button type="button" className="adventure-button adventure-button-primary" disabled={!resetInput} onClick={handleResetVerify}>
                                {de ? 'Prüfen' : 'Verify'}
                            </button>
                        </>
                    )}
                    {resetStep === 'NEW_CREDS' && (
                        <>
                            <label>{t('login.forgotNewPinPlaceholder')}
                                <input type="password" autoComplete="new-password" inputMode="numeric" maxLength={4} value={resetInput} onChange={e => setResetInput(e.target.value)} />
                            </label>
                            {errorMessage}
                            <button type="button" className="adventure-button adventure-button-primary" disabled={resetInput.length < 4} onClick={handleSaveNewCreds}>
                                {de ? 'PIN speichern' : 'Save PIN'}
                            </button>
                        </>
                    )}
                </div>
            </div>
        </div>
    );

    return null;
};

export default Login;
