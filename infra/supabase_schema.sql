-- Quantiva — Reference PostgreSQL + Supabase Auth RLS Schema
-- Note: In this AI Studio deployment, persistent user data is stored in Firebase Firestore
-- with equivalent strict ownership rules in firestore.rules. This SQL migration is provided
-- for deploying the external Supabase PostgreSQL backend.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 100),
  role TEXT NOT NULL DEFAULT 'analyst' CHECK (role IN ('analyst', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.subscription_entitlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  tier TEXT NOT NULL DEFAULT 'free' CHECK (tier IN ('free', 'plus', 'premium')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'past_due', 'canceled')),
  current_period_end TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_preferences (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  default_currency TEXT NOT NULL DEFAULT 'PKR' CHECK (default_currency IN ('PKR', 'USD')),
  default_exchange TEXT NOT NULL DEFAULT 'PSX' CHECK (default_exchange IN ('PSX', 'GLOBAL')),
  email_alerts_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  crisis_alerts_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.watchlists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 200),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.watchlist_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  watchlist_id UUID NOT NULL REFERENCES public.watchlists(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  symbol TEXT NOT NULL CHECK (symbol ~ '^[A-Z0-9.=^\\-]{1,16}$'),
  exchange TEXT NOT NULL CHECK (exchange IN ('PSX', 'GLOBAL')),
  company_name TEXT NOT NULL CHECK (char_length(company_name) BETWEEN 1 AND 120),
  notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 300),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (watchlist_id, symbol)
);

CREATE TABLE IF NOT EXISTS public.user_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  symbol TEXT NOT NULL CHECK (symbol ~ '^[A-Z0-9.=^\\-]{1,16}$'),
  condition_type TEXT NOT NULL CHECK (condition_type IN ('PRICE_ABOVE', 'PRICE_BELOW', 'ALPHA_LONG', 'ALPHA_SHORT', 'CRISIS_MODE')),
  threshold DOUBLE PRECISION NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('IN_APP', 'EMAIL')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'TRIGGERED', 'ARCHIVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.paper_portfolios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  currency TEXT NOT NULL CHECK (currency IN ('PKR', 'USD')),
  initial_capital NUMERIC(18, 4) NOT NULL CHECK (initial_capital > 0),
  cash_balance NUMERIC(18, 4) NOT NULL CHECK (cash_balance >= 0),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CLOSED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.paper_positions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id UUID NOT NULL REFERENCES public.paper_portfolios(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  symbol TEXT NOT NULL CHECK (symbol ~ '^[A-Z0-9.=^\\-]{1,16}$'),
  exchange TEXT NOT NULL CHECK (exchange IN ('PSX', 'GLOBAL')),
  quantity NUMERIC(18, 4) NOT NULL CHECK (quantity >= 0),
  avg_cost NUMERIC(18, 4) NOT NULL CHECK (avg_cost >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (portfolio_id, symbol)
);

CREATE TABLE IF NOT EXISTS public.paper_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id UUID NOT NULL REFERENCES public.paper_portfolios(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  symbol TEXT NOT NULL CHECK (symbol ~ '^[A-Z0-9.=^\\-]{1,16}$'),
  side TEXT NOT NULL CHECK (side IN ('BUY', 'SELL')),
  quantity NUMERIC(18, 4) NOT NULL CHECK (quantity > 0),
  price NUMERIC(18, 4) NOT NULL CHECK (price > 0),
  fee NUMERIC(18, 4) NOT NULL CHECK (fee >= 0),
  total_amount NUMERIC(18, 4) NOT NULL CHECK (total_amount > 0),
  currency TEXT NOT NULL CHECK (currency IN ('PKR', 'USD')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.generated_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  report_type TEXT NOT NULL CHECK (report_type IN ('MARKET_BRIEF', 'TICKER_DOSSIER', 'PORTFOLIO_AUDIT')),
  symbol TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL CHECK (char_length(summary) BETWEEN 1 AND 4000),
  format TEXT NOT NULL CHECK (format IN ('MARKDOWN', 'CSV', 'PDF_PRINT')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_watchlists_user ON public.watchlists(user_id);
CREATE INDEX IF NOT EXISTS idx_watchlist_items_user ON public.watchlist_items(user_id, watchlist_id);
CREATE INDEX IF NOT EXISTS idx_alerts_user_status ON public.user_alerts(user_id, status);
CREATE INDEX IF NOT EXISTS idx_paper_portfolios_user ON public.paper_portfolios(user_id);
CREATE INDEX IF NOT EXISTS idx_paper_tx_portfolio ON public.paper_transactions(portfolio_id, created_at DESC);

-- Enable Row Level Security on every application table
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.watchlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.watchlist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paper_portfolios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paper_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paper_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generated_reports ENABLE ROW LEVEL SECURITY;

-- Ownership Policies (prevent cross-tenant access and ownership column spoofing)
CREATE POLICY "profiles_owner_select" ON public.profiles FOR SELECT USING (auth.uid() = id);
CREATE POLICY "profiles_owner_update" ON public.profiles FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

CREATE POLICY "entitlements_owner_select" ON public.subscription_entitlements FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "preferences_owner_all" ON public.user_preferences FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "watchlists_owner_all" ON public.watchlists FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "watchlist_items_owner_all" ON public.watchlist_items FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "alerts_owner_all" ON public.user_alerts FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "paper_portfolios_owner_all" ON public.paper_portfolios FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "paper_positions_owner_all" ON public.paper_positions FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "paper_transactions_owner_select" ON public.paper_transactions FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "paper_transactions_owner_insert" ON public.paper_transactions FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "reports_owner_all" ON public.generated_reports FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
