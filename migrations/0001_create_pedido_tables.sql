CREATE TABLE IF NOT EXISTS pedidos (
  id UUID PRIMARY KEY,
  nome VARCHAR(160) NOT NULL,
  contato VARCHAR(254) NOT NULL,
  tipo_cor VARCHAR(16) NOT NULL CHECK (tipo_cor IN ('colorido', 'unica')),
  cor VARCHAR(80),
  tipo_medida VARCHAR(16) NOT NULL CHECK (tipo_medida IN ('comprimento', 'altura')),
  medida_cm NUMERIC NOT NULL CHECK (medida_cm > 0),
  prazo DATE NOT NULL,
  descricao VARCHAR(1000),
  consentimento_em TIMESTAMPTZ NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Novo'
    CHECK (status IN ('Novo', 'Orçado', 'Aprovado', 'Em produção', 'Pronto', 'Entregue', 'Cancelado')),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((tipo_cor = 'unica' AND NULLIF(BTRIM(cor), '') IS NOT NULL) OR tipo_cor = 'colorido')
);

CREATE INDEX IF NOT EXISTS pedidos_status_prazo_idx
  ON pedidos (status, prazo);

CREATE INDEX IF NOT EXISTS pedidos_criado_em_idx
  ON pedidos (criado_em DESC);

CREATE TABLE IF NOT EXISTS pedido_fotos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id UUID NOT NULL REFERENCES pedidos (id) ON DELETE CASCADE,
  object_key TEXT NOT NULL UNIQUE,
  content_type VARCHAR(32) NOT NULL
    CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  tamanho_bytes INTEGER NOT NULL CHECK (tamanho_bytes BETWEEN 1 AND 5242880),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS pedido_fotos_pedido_id_idx
  ON pedido_fotos (pedido_id);

CREATE TABLE IF NOT EXISTS pedido_rate_limits (
  client_hash CHAR(64) PRIMARY KEY,
  window_started_at TIMESTAMPTZ NOT NULL,
  request_count SMALLINT NOT NULL CHECK (request_count BETWEEN 1 AND 5)
);
