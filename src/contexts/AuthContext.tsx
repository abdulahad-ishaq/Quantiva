import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleAuthProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase.ts';
import {
  TIER_ENTITLEMENTS,
  alertCreateSchema,
  investigationSaveSchema,
  paperPortfolioCreateSchema,
  sanitizeText,
  watchlistItemCreateSchema,
} from '../lib/validation.ts';
import type {
  AlertDoc,
  GeneratedReportDoc,
  InvestigationDoc,
  InvestigationResult,
  PaperPortfolioDoc,
  PaperPositionDoc,
  PaperTransactionDoc,
  SubscriptionTier,
  TierEntitlements,
  UserPreferencesDoc,
  UserProfileDoc,
  WatchlistItemDoc,
} from '../types/quantiva.ts';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  authLoading: boolean;
  authError: string | null;
  profile: UserProfileDoc | null;
  preferences: UserPreferencesDoc | null;
  entitlements: TierEntitlements;
  watchlistItems: WatchlistItemDoc[];
  alerts: AlertDoc[];
  portfolios: PaperPortfolioDoc[];
  activePortfolioId: string | null;
  setActivePortfolioId: (id: string | null) => void;
  positions: PaperPositionDoc[];
  transactions: PaperTransactionDoc[];
  reports: GeneratedReportDoc[];
  investigations: InvestigationDoc[];
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
  addWatchlistTicker: (input: {
    symbol: string;
    exchange: 'PSX' | 'GLOBAL';
    companyName: string;
    notes?: string;
  }) => Promise<void>;
  removeWatchlistTicker: (symbol: string) => Promise<void>;
  createAlert: (input: {
    symbol: string;
    conditionType: AlertDoc['conditionType'];
    threshold: number;
    channel: AlertDoc['channel'];
  }) => Promise<void>;
  archiveAlert: (alertId: string) => Promise<void>;
  createPaperPortfolio: (input: {
    name: string;
    currency: 'PKR' | 'USD';
    initialCapital: number;
  }) => Promise<string>;
  executeValidatedPaperTrade: (params: {
    portfolio: PaperPortfolioDoc;
    execution: {
      symbol: string;
      exchange: 'PSX' | 'GLOBAL';
      side: 'BUY' | 'SELL';
      quantity: number;
      unitPrice: number;
      fee: number;
      totalAmount: number;
      currency: 'PKR' | 'USD';
    };
    existingPosition?: PaperPositionDoc;
  }) => Promise<void>;
  saveReport: (input: {
    title: string;
    reportType: GeneratedReportDoc['reportType'];
    symbol: string;
    summary: string;
    format: GeneratedReportDoc['format'];
  }) => Promise<void>;
  deleteReport: (reportId: string) => Promise<void>;
  saveInvestigation: (result: InvestigationResult) => Promise<string>;
  deleteInvestigation: (investigationId: string) => Promise<void>;
  updatePreferences: (input: {
    defaultCurrency: 'PKR' | 'USD';
    defaultExchange: 'PSX' | 'GLOBAL';
    emailAlertsEnabled: boolean;
    crisisAlertsEnabled: boolean;
  }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const DEFAULT_WATCHLIST_ID = 'default';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfileDoc | null>(null);
  const [preferences, setPreferences] = useState<UserPreferencesDoc | null>(null);
  const [watchlistItems, setWatchlistItems] = useState<WatchlistItemDoc[]>([]);
  const [alerts, setAlerts] = useState<AlertDoc[]>([]);
  const [portfolios, setPortfolios] = useState<PaperPortfolioDoc[]>([]);
  const [activePortfolioId, setActivePortfolioId] = useState<string | null>(null);
  const [positions, setPositions] = useState<PaperPositionDoc[]>([]);
  const [transactions, setTransactions] = useState<PaperTransactionDoc[]>([]);
  const [reports, setReports] = useState<GeneratedReportDoc[]>([]);
  const [investigations, setInvestigations] = useState<InvestigationDoc[]>([]);

  const ensureUserInitialized = useCallback(async (firebaseUser: User) => {
    const uid = firebaseUser.uid;
    const email = firebaseUser.email || 'analyst@quantiva.local';
    const displayName = sanitizeText(firebaseUser.displayName || email.split('@')[0] || 'Analyst').slice(0, 100);

    const userRef = doc(db, 'users', uid);
    try {
      const snap = await getDoc(userRef);
      if (!snap.exists()) {
        await setDoc(userRef, {
          uid,
          email,
          displayName,
          tier: 'free',
          role: 'analyst',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
    }

    const prefRef = doc(db, 'users', uid, 'preferences', 'settings');
    try {
      const prefSnap = await getDoc(prefRef);
      if (!prefSnap.exists()) {
        await setDoc(prefRef, {
          userId: uid,
          defaultCurrency: 'PKR',
          defaultExchange: 'PSX',
          emailAlertsEnabled: false,
          crisisAlertsEnabled: true,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/preferences/settings`);
    }

    const wlRef = doc(db, 'users', uid, 'watchlists', DEFAULT_WATCHLIST_ID);
    try {
      const wlSnap = await getDoc(wlRef);
      if (!wlSnap.exists()) {
        await setDoc(wlRef, {
          userId: uid,
          name: 'Primary PSX Watchlist',
          description: 'Core tracked equities for signal and sentiment monitoring',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/watchlists/${DEFAULT_WATCHLIST_ID}`);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        try {
          await ensureUserInitialized(firebaseUser);
        } catch (err) {
          console.error('Initialization error:', err);
        }
      } else {
        setProfile(null);
        setPreferences(null);
        setWatchlistItems([]);
        setAlerts([]);
        setPortfolios([]);
        setActivePortfolioId(null);
        setPositions([]);
        setTransactions([]);
        setReports([]);
        setInvestigations([]);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, [ensureUserInitialized]);

  // Real-time listeners scoped strictly to authenticated UID
  useEffect(() => {
    if (!authReady || !user) return;
    const uid = user.uid;

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfileDoc);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`)
    );

    const unsubPrefs = onSnapshot(
      doc(db, 'users', uid, 'preferences', 'settings'),
      (snap) => {
        if (snap.exists()) {
          setPreferences(snap.data() as UserPreferencesDoc);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}/preferences/settings`)
    );

    const wlItemsPath = `users/${uid}/watchlists/${DEFAULT_WATCHLIST_ID}/items`;
    const unsubWlItems = onSnapshot(
      query(collection(db, wlItemsPath), where('userId', '==', uid)),
      (snap) => {
        setWatchlistItems(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WatchlistItemDoc, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, wlItemsPath)
    );

    const alertsPath = `users/${uid}/alerts`;
    const unsubAlerts = onSnapshot(
      query(collection(db, alertsPath), where('userId', '==', uid), orderBy('createdAt', 'desc')),
      (snap) => {
        setAlerts(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AlertDoc, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, alertsPath)
    );

    const portfoliosPath = `users/${uid}/paperPortfolios`;
    const unsubPortfolios = onSnapshot(
      query(collection(db, portfoliosPath), where('userId', '==', uid), orderBy('createdAt', 'desc')),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PaperPortfolioDoc, 'id'>),
        }));
        setPortfolios(list);
        setActivePortfolioId((prev) => {
          if (prev && list.some((p) => p.id === prev)) return prev;
          return list[0]?.id ?? null;
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, portfoliosPath)
    );

    const reportsPath = `users/${uid}/reports`;
    const unsubReports = onSnapshot(
      query(collection(db, reportsPath), where('userId', '==', uid), orderBy('createdAt', 'desc')),
      (snap) => {
        setReports(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GeneratedReportDoc, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, reportsPath)
    );

    const investigationsPath = `users/${uid}/investigations`;
    const unsubInvestigations = onSnapshot(
      query(collection(db, investigationsPath), where('userId', '==', uid), orderBy('createdAt', 'desc')),
      (snap) => {
        setInvestigations(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InvestigationDoc, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, investigationsPath)
    );

    return () => {
      unsubProfile();
      unsubPrefs();
      unsubWlItems();
      unsubAlerts();
      unsubPortfolios();
      unsubReports();
      unsubInvestigations();
    };
  }, [authReady, user]);

  // Active Paper Portfolio Positions & Transactions listeners
  useEffect(() => {
    if (!authReady || !user || !activePortfolioId) {
      setPositions([]);
      setTransactions([]);
      return;
    }

    const uid = user.uid;
    const posPath = `users/${uid}/paperPortfolios/${activePortfolioId}/positions`;
    const txPath = `users/${uid}/paperPortfolios/${activePortfolioId}/transactions`;

    const unsubPos = onSnapshot(
      query(collection(db, posPath), where('userId', '==', uid)),
      (snap) => {
        setPositions(snap.docs.map((d) => d.data() as PaperPositionDoc));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, posPath)
    );

    const unsubTx = onSnapshot(
      query(collection(db, txPath), where('userId', '==', uid), orderBy('createdAt', 'desc')),
      (snap) => {
        setTransactions(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PaperTransactionDoc, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, txPath)
    );

    return () => {
      unsubPos();
      unsubTx();
    };
  }, [authReady, user, activePortfolioId]);

  const signInWithGoogle = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to complete Google sign-in.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const signOutUser = async () => {
    await signOut(auth);
  };

  const getIdToken = async (): Promise<string | null> => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  };

  const tier: SubscriptionTier = profile?.tier ?? 'free';
  const entitlements = TIER_ENTITLEMENTS[tier];

  const addWatchlistTicker = async (input: {
    symbol: string;
    exchange: 'PSX' | 'GLOBAL';
    companyName: string;
    notes?: string;
  }) => {
    if (!user) throw new Error('Please sign in to save tickers to your watchlist.');
    const parsed = watchlistItemCreateSchema.parse({
      ...input,
      notes: sanitizeText(input.notes || ''),
      companyName: sanitizeText(input.companyName),
    });

    if (
      !watchlistItems.some((item) => item.symbol === parsed.symbol) &&
      watchlistItems.length >= entitlements.maxWatchlistTickers
    ) {
      throw new Error(
        `Your ${entitlements.label} plan allows up to ${entitlements.maxWatchlistTickers} tracked ticker${
          entitlements.maxWatchlistTickers === 1 ? '' : 's'
        }. Remove a ticker or review subscription tiers.`
      );
    }

    const itemId = parsed.symbol.replace(/[^a-zA-Z0-9_-]/g, '_');
    const path = `users/${user.uid}/watchlists/${DEFAULT_WATCHLIST_ID}/items/${itemId}`;
    try {
      await setDoc(doc(db, path), {
        userId: user.uid,
        watchlistId: DEFAULT_WATCHLIST_ID,
        symbol: parsed.symbol,
        exchange: parsed.exchange,
        companyName: parsed.companyName,
        notes: parsed.notes,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const removeWatchlistTicker = async (symbol: string) => {
    if (!user) throw new Error('Authentication required.');
    const itemId = symbol.replace(/[^a-zA-Z0-9_-]/g, '_');
    const path = `users/${user.uid}/watchlists/${DEFAULT_WATCHLIST_ID}/items/${itemId}`;
    try {
      await deleteDoc(doc(db, path));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const createAlert = async (input: {
    symbol: string;
    conditionType: AlertDoc['conditionType'];
    threshold: number;
    channel: AlertDoc['channel'];
  }) => {
    if (!user) throw new Error('Please sign in to create market alerts.');
    const parsed = alertCreateSchema.parse(input);
    const alertId = `al_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const path = `users/${user.uid}/alerts/${alertId}`;
    try {
      await setDoc(doc(db, path), {
        userId: user.uid,
        symbol: parsed.symbol,
        conditionType: parsed.conditionType,
        threshold: parsed.threshold,
        channel: parsed.channel,
        status: 'ACTIVE',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const archiveAlert = async (alertId: string) => {
    if (!user) throw new Error('Authentication required.');
    const path = `users/${user.uid}/alerts/${alertId}`;
    try {
      await updateDoc(doc(db, path), {
        status: 'ARCHIVED',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const createPaperPortfolio = async (input: {
    name: string;
    currency: 'PKR' | 'USD';
    initialCapital: number;
  }): Promise<string> => {
    if (!user) throw new Error('Please sign in to create a paper portfolio.');
    const parsed = paperPortfolioCreateSchema.parse({
      ...input,
      name: sanitizeText(input.name),
    });
    const portfolioId = `pf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const path = `users/${user.uid}/paperPortfolios/${portfolioId}`;
    try {
      await setDoc(doc(db, path), {
        userId: user.uid,
        name: parsed.name,
        currency: parsed.currency,
        initialCapital: parsed.initialCapital,
        cashBalance: parsed.initialCapital,
        status: 'ACTIVE',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setActivePortfolioId(portfolioId);
      return portfolioId;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const executeValidatedPaperTrade = async (params: {
    portfolio: PaperPortfolioDoc;
    execution: {
      symbol: string;
      exchange: 'PSX' | 'GLOBAL';
      side: 'BUY' | 'SELL';
      quantity: number;
      unitPrice: number;
      fee: number;
      totalAmount: number;
      currency: 'PKR' | 'USD';
    };
    existingPosition?: PaperPositionDoc;
  }) => {
    if (!user) throw new Error('Authentication required.');
    const uid = user.uid;
    const { portfolio, execution, existingPosition } = params;

    const batch = writeBatch(db);
    const portfolioRef = doc(db, 'users', uid, 'paperPortfolios', portfolio.id);
    const posRef = doc(db, 'users', uid, 'paperPortfolios', portfolio.id, 'positions', execution.symbol);
    const txId = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const txRef = doc(db, 'users', uid, 'paperPortfolios', portfolio.id, 'transactions', txId);

    if (execution.side === 'BUY') {
      const nextCash = Number((portfolio.cashBalance - execution.totalAmount).toFixed(4));
      const oldQty = existingPosition?.quantity ?? 0;
      const oldAvg = existingPosition?.avgCost ?? 0;
      const newQty = Number((oldQty + execution.quantity).toFixed(4));
      const newAvg =
        newQty > 0
          ? Number(((oldQty * oldAvg + execution.quantity * execution.unitPrice) / newQty).toFixed(4))
          : execution.unitPrice;

      batch.update(portfolioRef, {
        cashBalance: nextCash,
        updatedAt: serverTimestamp(),
      });
      batch.set(posRef, {
        userId: uid,
        portfolioId: portfolio.id,
        symbol: execution.symbol,
        exchange: execution.exchange,
        quantity: newQty,
        avgCost: newAvg,
        updatedAt: serverTimestamp(),
      });
    } else {
      const nextCash = Number((portfolio.cashBalance + execution.totalAmount).toFixed(4));
      const oldQty = existingPosition?.quantity ?? 0;
      const newQty = Number(Math.max(0, oldQty - execution.quantity).toFixed(4));

      batch.update(portfolioRef, {
        cashBalance: nextCash,
        updatedAt: serverTimestamp(),
      });
      if (newQty <= 0) {
        batch.delete(posRef);
      } else {
        batch.set(posRef, {
          userId: uid,
          portfolioId: portfolio.id,
          symbol: execution.symbol,
          exchange: execution.exchange,
          quantity: newQty,
          avgCost: existingPosition?.avgCost ?? execution.unitPrice,
          updatedAt: serverTimestamp(),
        });
      }
    }

    batch.set(txRef, {
      userId: uid,
      portfolioId: portfolio.id,
      symbol: execution.symbol,
      side: execution.side,
      quantity: execution.quantity,
      price: execution.unitPrice,
      fee: execution.fee,
      totalAmount: execution.totalAmount,
      currency: execution.currency,
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/paperPortfolios/${portfolio.id}`);
    }
  };

  const saveReport = async (input: {
    title: string;
    reportType: GeneratedReportDoc['reportType'];
    symbol: string;
    summary: string;
    format: GeneratedReportDoc['format'];
  }) => {
    if (!user) throw new Error('Please sign in to save intelligence reports.');
    const reportId = `rp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const path = `users/${user.uid}/reports/${reportId}`;
    try {
      await setDoc(doc(db, path), {
        userId: user.uid,
        title: sanitizeText(input.title).slice(0, 120),
        reportType: input.reportType,
        symbol: sanitizeText(input.symbol).toUpperCase().slice(0, 16),
        summary: sanitizeText(input.summary).slice(0, 4000),
        format: input.format,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const deleteReport = async (reportId: string) => {
    if (!user) throw new Error('Authentication required.');
    const path = `users/${user.uid}/reports/${reportId}`;
    try {
      await deleteDoc(doc(db, path));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const saveInvestigation = async (result: InvestigationResult): Promise<string> => {
    if (!user) throw new Error('Please sign in to save investigations to your history.');
    const safeDocId = result.investigationId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
    const compactPayload: InvestigationResult = {
      ...result,
      toolActivity: result.toolActivity.map((t) => ({
        ...t,
        rawOutput: undefined,
      })),
    };
    let reportJson = JSON.stringify(result);
    if (reportJson.length > 27500) {
      reportJson = JSON.stringify(compactPayload).slice(0, 27500);
    }

    const parsed = investigationSaveSchema.parse({
      question: sanitizeText(result.question).slice(0, 1200),
      executiveSummary: sanitizeText(result.report.executiveSummary).slice(0, 2000),
      dataMode: result.dataMode,
      toolsUsedCount: result.toolActivity.length,
      sourceCount: result.report.sourcesAndTimestamps.length,
      reportJson,
    });

    const path = `users/${user.uid}/investigations/${safeDocId}`;
    try {
      await setDoc(doc(db, path), {
        userId: user.uid,
        question: parsed.question,
        executiveSummary: parsed.executiveSummary,
        dataMode: parsed.dataMode,
        toolsUsedCount: parsed.toolsUsedCount,
        sourceCount: parsed.sourceCount,
        reportJson: parsed.reportJson,
        createdAt: serverTimestamp(),
      });
      return safeDocId;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const deleteInvestigation = async (investigationId: string) => {
    if (!user) throw new Error('Authentication required.');
    const path = `users/${user.uid}/investigations/${investigationId}`;
    try {
      await deleteDoc(doc(db, path));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const updatePreferences = async (input: {
    defaultCurrency: 'PKR' | 'USD';
    defaultExchange: 'PSX' | 'GLOBAL';
    emailAlertsEnabled: boolean;
    crisisAlertsEnabled: boolean;
  }) => {
    if (!user) throw new Error('Authentication required.');
    const path = `users/${user.uid}/preferences/settings`;
    try {
      await setDoc(doc(db, path), {
        userId: user.uid,
        ...input,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        authLoading,
        authError,
        profile,
        preferences,
        entitlements,
        watchlistItems,
        alerts,
        portfolios,
        activePortfolioId,
        setActivePortfolioId,
        positions,
        transactions,
        reports,
        investigations,
        signInWithGoogle,
        signOutUser,
        getIdToken,
        addWatchlistTicker,
        removeWatchlistTicker,
        createAlert,
        archiveAlert,
        createPaperPortfolio,
        executeValidatedPaperTrade,
        saveReport,
        deleteReport,
        saveInvestigation,
        deleteInvestigation,
        updatePreferences,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
