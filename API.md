# motorWorking API

**Versão:** `1.0` · **Base URL:** `https://api.motorworking.app` (produção) · **Prefixo:** `/api`

API REST do motorWorking, com Supabase/Postgres como persistência. A cadeia de atribuição é **padrinho → motorista → passageiro**. O frontend estático atual continua compatível com os campos legados `id`, `name`, `service`, `category`, `whatsapp`, `photo`, `website` e `sponsor`; a API usa `camelCase` e nomes explícitos.

> Este documento é o contrato de integração. IDs são UUID v4. Datas são ISO 8601 UTC. Valores monetários são inteiros em centavos (`amountCents`).

## 1. Convenções HTTP

- `Content-Type: application/json` em requests com corpo.
- `Authorization: Bearer <supabase-access-token>` nas operações administrativas. Links públicos de QR podem usar endpoints públicos limitados, sem token.
- `Accept: application/json`.
- `X-Request-Id` é aceito pelo servidor e devolvido na resposta; se ausente, o servidor gera um UUID.
- Respostas de sucesso têm o resource no corpo ou o envelope indicado abaixo.
- Campos desconhecidos são rejeitados (`strict`), não ignorados.
- Soft delete: resources não são apagados fisicamente. Um `DELETE` repetido retorna `204`.

### Paginação e listas

Toda operação `GET` de coleção aceita `page` e `pageSize`:

```ts
interface PageQuery {
  page?: number;       // inteiro >= 1; default 1
  pageSize?: number;   // inteiro entre 1 e 100; default 20
  sortBy?: string;     // somente campos allowlisted pelo endpoint
  sortOrder?: 'ASC' | 'DESC'; // default DESC
}
interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
}
interface ListResponse<T> { data: T[]; meta: PageMeta; }
```

A paginação usa `page`/`pageSize` (não offset exposto). `total` é o total filtrado antes da página.

### Erros

Todos os status de erro usam exatamente este formato, inclusive autenticação, validação e 404:

```ts
interface ApiError<TDetails = unknown> {
  error: {
    code: string;       // estável, UPPER_SNAKE_CASE
    message: string;    // humano, em português
    details?: TDetails;
    requestId?: string;
  };
}
interface ValidationIssue { path: string; message: string; code: string; }
// Exemplo: { error: { code: 'VALIDATION_ERROR', message: 'Revise os campos enviados.', details: { issues: [...] } } }
```

| Status | Códigos usuais | Quando |
|---:|---|---|
| 400 | `INVALID_JSON`, `INVALID_QUERY`, `VALIDATION_ERROR` | corpo/query malformado |
| 401 | `UNAUTHENTICATED`, `TOKEN_EXPIRED` | token ausente/inválido |
| 403 | `FORBIDDEN` | usuário sem permissão |
| 404 | `NOT_FOUND` | resource inexistente ou soft-deleted |
| 409 | `DUPLICATE_RESOURCE`, `INVALID_STATE` | conflito de unicidade/estado |
| 422 | `BUSINESS_RULE_VIOLATION` | regra de negócio não atendida |
| 429 | `RATE_LIMITED` | limite excedido; enviar `Retry-After` |
| 500 | `INTERNAL_ERROR` | erro inesperado; nunca expor SQL/stack |

## 2. Tipos compartilhados

```ts
type UUID = string; // formato /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
type ISODate = string; // date-time UTC

type UserStatus = 'ACTIVE' | 'INACTIVE';
type PassengerOrigin = 'QR' | 'INDICADOR' | 'MARKETING';
type ReferralStatus = 'CAPTURED' | 'CONTACTED' | 'CONVERTED' | 'REWARDED' | 'CANCELLED';
type RewardType = 'PROVIDER_COMMISSION' | 'DRIVER_RECOGNITION' | 'PASSENGER_BONUS';
type RewardStatus = 'PENDING' | 'APPROVED' | 'PAID' | 'CANCELLED';
type SERVICE_CATEGORY =
  | "TRANSPORTE"      // táxi, aplicativo, fretes
  | "ENTREGAS"         // motoboy, Correios, logística
  | "SERVICOS_HOME"    // encanador, eletricista, pintor, marceneiro
  | "SAUDE_BEMESTAR"   // massagista, personal, nutricionista
  | "EDUCACAO_AULAS"   // reforço, idiomas, música, consultoria técnica
  | "TECNOLOGIA"       // webdesigner, programador, designer gráfico
  | "COMERCIO"         // mercadinho, vendas, produtos artesanais
  | "EVENTOS"          // DJs, fotógrafos, Buffet, decoração
  | "BELEZA"           // cabeleireiro, manicure, maquiador
  | "ADMINISTRATIVO"   // contabilidade, advocacia, consultoria
  | "PET_SHOP"         // banho e tosa, passeador, hospedagem
  | "OUTROS";          // categoria livre (campo texto opcional)

interface AuditFields { createdAt: ISODate; updatedAt: ISODate; deletedAt: ISODate | null; }
interface AuditUserFields { createdBy: UUID | null; updatedBy: UUID | null; }
interface Money { amountCents: number; currency: 'BRL'; }
```

## 3. Recursos e contratos TypeScript

### 3.1 Padrinho

`Padrinho` é o prestador, SaaS, empresa ou comércio que patrocina a indicação e possui a vitrine de serviços.

```ts
interface Padrinho extends AuditFields, AuditUserFields {
  id: UUID;
  slug: string;             // [a-z0-9-], 3–80, único
  name: string;             // 2–120
  description: string | null; // <= 2.000
  servico_descricao?: string; // para "OUTROS", descrever o serviço específico
  whatsapp: string;         // E.164, ex. 5511999999999
  email: string | null;
  website: string | null;  // URL https/http
  logoUrl: string | null;  // URL https
  status: UserStatus;
}
interface CreatePadrinhoInput {
  name: string;
  description?: string | null;
  servico_descricao?: string; // para "OUTROS", descrever o serviço específico
  whatsapp: string;
  email?: string | null;
  website?: string | null;
  logoUrl?: string | null;
  status?: UserStatus;
}
interface UpdatePadrinhoInput extends Partial<CreatePadrinhoInput> {}
```

### 3.2 Motorista

O `padrinhoId` é obrigatório. Um motorista pode ter apenas um vínculo ativo no MVP; trocar o padrinho exige `PUT` e cria evento de auditoria.

```ts
interface Motorista extends AuditFields, AuditUserFields {
  id: UUID;
  slug: string;                // compatível com ?slug= do frontend
  name: string;
  padrinhoId: UUID;
  vehicleDescription: string;  // ex. "Onix branco · ABC-1234"
  vehiclePhotoUrl: string | null;
  whatsapp: string;
  email: string | null;
  website: string | null;
  category: SERVICE_CATEGORY;
  status: UserStatus;
  qrLinks: { passenger: string; showcase: string };
}
interface CreateMotoristaInput {
  name: string;
  padrinhoId: UUID;
  vehicleDescription: string;
  vehiclePhotoUrl?: string | null;
  whatsapp: string;
  email?: string | null;
  website?: string | null;
  category: SERVICE_CATEGORY;
}
interface UpdateMotoristaInput extends Partial<Omit<CreateMotoristaInput, 'padrinhoId'>> {
  padrinhoId?: UUID;
  status?: UserStatus;
}
```

**Compatibilidade com o mockup:** `name`, `vehicleDescription`, `whatsapp`, `vehiclePhotoUrl`, `category` correspondem respectivamente ao `name`, `vehicle`, `whatsapp`, `photo`, `service/category` usados por `mock-motorista.html` e `app.js`. A API deve fornecer um adapter de leitura para `photo` e `service` quando o frontend legado ainda não tiver sido migrado.

### 3.3 Passageiro

O cadastro pode vir de QR, de outro indicador ou de uma campanha de marketing. `padrinhoId` e `motoristaId` ficam preenchidos para `QR` e `INDICADOR`; em `MARKETING`, podem ser nulos.

```ts
interface Passageiro extends AuditFields {
  id: UUID;
  name: string;
  whatsapp: string;
  email: string | null;
  origin: PassengerOrigin;
  padrinhoId: UUID | null;
  motoristaId: UUID | null;
  referralId: UUID | null;
  serviceId: UUID | null;
  consentAt: ISODate;
  status: UserStatus;
}
interface CreatePassageiroInput {
  name: string;
  whatsapp: string;
  email?: string | null;
  origin: PassengerOrigin;
  motoristaId?: UUID;
  padrinhoId?: UUID;
  serviceId?: UUID | null;
  referralToken?: string; // token assinado presente no QR; preferido a IDs soltos
  consent: { marketing: boolean; at: ISODate };
}
```

Regra de borda: para `origin: 'QR'`, `referralToken` é obrigatório e IDs enviados pelo cliente são conferidos contra o token; não aceitar um `padrinhoId` arbitrário. Para `INDICADOR`, `motoristaId` e `padrinhoId` são obrigatórios. Para `MARKETING`, `campaign` é obrigatório via query ou body interno.

### 3.4 Serviço

```ts
interface Servico extends AuditFields {
  id: UUID;
  padrinhoId: UUID;
  name: string;
  description: string | null;
  category: SERVICE_CATEGORY;
  price: Money | null;
  whatsapp: string | null; // se diferente do padrinho
  imageUrl: string | null;
  sortOrder: number;
  status: UserStatus;
}
interface CreateServicoInput {
  padrinhoId: UUID;
  name: string;
  description?: string | null;
  category: SERVICE_CATEGORY;
  price?: Money | null;
  whatsapp?: string | null;
  imageUrl?: string | null;
  sortOrder?: number;
}
interface UpdateServicoInput extends Partial<Omit<CreateServicoInput, 'padrinhoId'>> {}
```

### 3.5 Indicação e recompensas

Uma indicação é criada na captura do passageiro; conversão e recompensas são transições controladas no backend.

```ts
interface Indicacao extends AuditFields {
  id: UUID;
  token: string;                 // opaco; nunca expor dados pessoais
  origin: PassengerOrigin;
  padrinhoId: UUID;
  motoristaId: UUID | null;
  passageiroId: UUID | null;
  serviceId: UUID | null;
  status: ReferralStatus;
  capturedAt: ISODate;
  convertedAt: ISODate | null;
  metadata: Record<string, string>;
  rewards: Recompensa[];
}
interface CreateIndicacaoInput {
  origin: PassengerOrigin;
  padrinhoId: UUID;
  motoristaId?: UUID;
  serviceId?: UUID | null;
  passageiroId?: UUID | null;
  referralToken?: string;
  metadata?: Record<string, string>;
}
interface UpdateIndicacaoStatusInput {
  status: 'CONTACTED' | 'CONVERTED' | 'CANCELLED';
  note?: string;
}
interface Recompensa extends AuditFields {
  id: UUID;
  indicacaoId: UUID;
  beneficiaryType: 'PADRINHO' | 'MOTORISTA' | 'PASSAGEIRO';
  beneficiaryId: UUID;
  type: RewardType;
  amount: Money | null;
  status: RewardStatus;
  paidAt: ISODate | null;
}
```

## 4. Endpoints REST

Todos os `GET` de coleção abaixo aceitam `page`, `pageSize`, `sortBy` e `sortOrder`. Todos os `POST` retornam `201` com o resource criado. Todos os `DELETE` são idempotentes e retornam `204` mesmo se o resource já estiver deletado ou ausente (não revelar existência).

### 4.1 `/api/padrinhos`

| Verbo e path | Query/body | Sucesso | Erros principais |
|---|---|---:|---|
| `GET /api/padrinhos` | `status`, `search`, paginação | `200 ListResponse<Padrinho>` | 400, 401 |
| `POST /api/padrinhos` | `CreatePadrinhoInput` | `201 Padrinho` | 400, 401, 409 |
| `GET /api/padrinhos/:padrinhoId` | — | `200 Padrinho` | 401, 404 |
| `PATCH /api/padrinhos/:padrinhoId` | `UpdatePadrinhoInput` | `200 Padrinho` | 400, 401, 404, 409 |
| `DELETE /api/padrinhos/:padrinhoId` | — | `204` | 401, 403 |

`GET /api/padrinhos/:padrinhoId` pode receber `?include=servicos` para retornar `Padrinho & { servicos: Servico[] }`; a lista de serviços ainda respeita `page`/`pageSize` quando chamada pelo endpoint próprio.

### 4.2 `/api/motoristas`

| Verbo e path | Query/body | Sucesso | Erros principais |
|---|---|---:|---|
| `GET /api/motoristas` | `padrinhoId`, `category`, `status`, `search`, paginação | `200 ListResponse<Motorista>` | 400, 401 |
| `POST /api/motoristas` | `CreateMotoristaInput` | `201 Motorista` | 400, 401, 404, 409 |
| `GET /api/motoristas/:motoristaId` | `include=qrLinks` opcional | `200 Motorista` | 401, 404 |
| `PATCH /api/motoristas/:motoristaId` | `UpdateMotoristaInput` | `200 Motorista` | 400, 401, 404, 409 |
| `DELETE /api/motoristas/:motoristaId` | — | `204` | 401, 403 |
| `POST /api/motoristas/:motoristaId/qr-links` | `{}` (regenera token) | `201 { passenger, showcase }` | 401, 404, 422 |

### 4.3 `/api/passageiros`

| Verbo e path | Query/body | Sucesso | Erros principais |
|---|---|---:|---|
| `GET /api/passageiros` | `origin`, `motoristaId`, `padrinhoId`, `status`, paginação | `200 ListResponse<Passageiro>` | 400, 401 |
| `POST /api/passageiros` | `CreatePassageiroInput` | `201 Passageiro` | 400, 404, 409, 422 |
| `GET /api/passageiros/:passageiroId` | — | `200 Passageiro` | 401, 404 |
| `PATCH /api/passageiros/:passageiroId` | campos de contato/status | `200 Passageiro` | 400, 401, 404 |
| `DELETE /api/passageiros/:passageiroId` | — | `204` | 401, 403 |

O `POST` é público somente para cadastro via QR e é limitado por IP/token. Para evitar duplicatas, WhatsApp normalizado + `padrinhoId` ativo gera `409 DUPLICATE_RESOURCE` ou, se a política de produto preferir, resposta idempotente com o registro existente usando `Idempotency-Key`.

### 4.4 `/api/servicos`

| Verbo e path | Query/body | Sucesso | Erros principais |
|---|---|---:|---|
| `GET /api/servicos` | `padrinhoId` obrigatório, `category`, `status`, paginação | `200 ListResponse<Servico>` | 400, 401 |
| `POST /api/servicos` | `CreateServicoInput` | `201 Servico` | 400, 401, 404, 409 |
| `GET /api/servicos/:servicoId` | — | `200 Servico` | 401, 404 |
| `PATCH /api/servicos/:servicoId` | `UpdateServicoInput` | `200 Servico` | 400, 401, 404 |
| `DELETE /api/servicos/:servicoId` | — | `204` | 401, 403 |

### 4.5 `/api/indicacoes`

| Verbo e path | Query/body | Sucesso | Erros principais |
|---|---|---:|---|
| `GET /api/indicacoes` | `status`, `origin`, `padrinhoId`, `motoristaId`, `from`, `to`, paginação | `200 ListResponse<Indicacao>` | 400, 401 |
| `POST /api/indicacoes` | `CreateIndicacaoInput` | `201 Indicacao` | 400, 401, 404, 409, 422 |
| `GET /api/indicacoes/:indicacaoId` | — | `200 Indicacao` | 401, 404 |
| `PATCH /api/indicacoes/:indicacaoId/status` | `UpdateIndicacaoStatusInput` | `200 Indicacao` | 400, 401, 404, 409, 422 |
| `GET /api/indicacoes/:indicacaoId/recompensas` | paginação | `200 ListResponse<Recompensa>` | 400, 401, 404 |

Transições válidas: `CAPTURED → CONTACTED → CONVERTED → REWARDED`; `CAPTURED`/`CONTACTED` podem ir para `CANCELLED`. Somente o backend cria `Recompensa`; a transição para `REWARDED` é transacional e idempotente.

## 5. Validação nas bordas

A implementação recomendada é Zod (ou equivalente) no handler, antes do Supabase. O schema deve ser compartilhado entre API e testes; nunca confiar em validação somente no banco.

```ts
import { z } from 'zod';
const uuid = z.string().uuid();
const e164 = z.string().regex(/^\d{10,15}$/, 'Use telefone em formato E.164 sem +.');
const url = z.string().url().refine(v => /^https?:\/\//.test(v), 'URL deve usar http ou https.');
const name = z.string().trim().min(2).max(120);
const category = z.enum(['TRANSPORTE', 'ENTREGAS', 'SERVICOS_HOME', 'SAUDE_BEMESTAR', 'EDUCACAO_AULAS', 'TECNOLOGIA', 'COMERCIO', 'EVENTOS', 'BELEZA', 'ADMINISTRATIVO', 'PET_SHOP', 'OUTROS']);
const money = z.object({ amountCents: z.number().int().nonnegative().max(100_000_000), currency: z.literal('BRL') });

export const createPadrinhoSchema = z.object({
  name, description: z.string().trim().max(2000).nullable().optional(), whatsapp: e164,
  email: z.string().email().max(254).nullable().optional(), website: url.nullable().optional(), logoUrl: url.nullable().optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
}).strict();

export const createMotoristaSchema = z.object({
  name, padrinhoId: uuid, vehicleDescription: z.string().trim().min(2).max(160),
  vehiclePhotoUrl: url.nullable().optional(), whatsapp: e164,
  email: z.string().email().max(254).nullable().optional(), website: url.nullable().optional(), category,
}).strict();

export const createPassageiroSchema = z.object({
  name, whatsapp: e164, email: z.string().email().max(254).nullable().optional(),
  origin: z.enum(['QR', 'INDICADOR', 'MARKETING']), motoristaId: uuid.optional(), padrinhoId: uuid.optional(),
  serviceId: uuid.nullable().optional(), referralToken: z.string().regex(/^[A-Za-z0-9_-]{32,256}$/).optional(),
  consent: z.object({ marketing: z.boolean(), at: z.string().datetime({ offset: true }) }),
}).strict();

export const createServicoSchema = z.object({
  padrinhoId: uuid, name, description: z.string().trim().max(2000).nullable().optional(), category,
  price: money.nullable().optional(), whatsapp: e164.nullable().optional(), imageUrl: url.nullable().optional(),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
}).strict();

export const createIndicacaoSchema = z.object({
  origin: z.enum(['QR', 'INDICADOR', 'MARKETING']), padrinhoId: uuid, motoristaId: uuid.optional(),
  serviceId: uuid.nullable().optional(), passageiroId: uuid.nullable().optional(),
  referralToken: z.string().regex(/^[A-Za-z0-9_-]{32,256}$/).optional(),
  metadata: z.record(z.string().max(200)).optional(),
}).strict();
```

Além do schema: normalizar WhatsApp antes de validar unicidade; conferir que cada FK existe, está ativo e pertence à mesma cadeia; limitar `pageSize <= 100`, `search <= 120` e `metadata` a 20 chaves; rejeitar datas futuras em `from`/`to`; aplicar rate limit em QR/passageiro; registrar consentimento e `requestId` sem logar telefone/e-mail em texto puro.

## 6. Padrão de QR Code e atribuição

### QR 1 — cadastro de passageiro

URL pública, curta e estável:

```text
https://motorworking.app/cadastro-passageiro?t=<referralToken>&origem=qr
```

O `referralToken` é um token opaco assinado/aleatório, com pelo menos 128 bits, persistido em `qr_links.token_hash` (somente hash no banco). O payload lógico associado ao token contém `motoristaId`, `padrinhoId`, versão e expiração; não colocar nome, telefone ou e-mail no QR. `origem=qr` é o valor de URL em minúsculas por compatibilidade, convertido para `QR` na API.

Forma legada aceita durante migração (não gerar novos links assim):

```text
/cadastro-passageiro?origem=qr&motorista=<motoristaSlug>&padrinho=<padrinhoSlug>
```

O servidor resolve slugs, valida o vínculo atual e emite novo token; nunca confiar em IDs/slugs enviados para atribuir comissão sem conferência.

### QR 2 — vitrine de serviços do padrinho

```text
https://motorworking.app/?vitrine=true&padrinho=<padrinhoSlug>&motorista=<motoristaSlug>
```

Preferido para links novos:

```text
https://motorworking.app/vitrine/<padrinhoSlug>?ref=<referralToken>&origem=qr
```

QR 2 é público e somente de leitura; o token opcional atribui a visualização/conversão ao motorista. A vitrine lista `GET /api/servicos?padrinhoId=...` e não expõe dados administrativos.

### Regras de segurança do QR

1. Use HTTPS e URL encode (`encodeURIComponent`) em todos os parâmetros.
2. Tokens não são IDs sequenciais, não contêm PII e têm expiração/rotação revogável.
3. O backend deriva `padrinhoId` do vínculo do motorista; se houver divergência, retornar `422 BUSINESS_RULE_VIOLATION`.
4. QR inválido/expirado mostra uma página humana e retorna `400 INVALID_REFERRAL_TOKEN`; não vazar se o UUID existia.
5. Eventos de leitura podem ser registrados, mas conversão só ocorre quando o passageiro envia cadastro com consentimento.

## 7. Esquema relacional Supabase/Postgres

Supabase Auth fornece `auth.users.id`. As tabelas de domínio usam UUID e RLS; `created_at`/`updated_at` são `timestamptz`.

```sql
create type user_status as enum ('ACTIVE', 'INACTIVE');
create type passenger_origin as enum ('QR', 'INDICADOR', 'MARKETING');
create type referral_status as enum ('CAPTURED', 'CONTACTED', 'CONVERTED', 'REWARDED', 'CANCELLED');
create type service_category as enum ('TRANSPORTE', 'ENTREGAS', 'SERVICOS_HOME', 'SAUDE_BEMESTAR', 'EDUCACAO_AULAS', 'TECNOLOGIA', 'COMERCIO', 'EVENTOS', 'BELEZA', 'ADMINISTRATIVO', 'PET_SHOP', 'OUTROS');
create type reward_type as enum ('PROVIDER_COMMISSION', 'DRIVER_RECOGNITION', 'PASSENGER_BONUS');
create type reward_status as enum ('PENDING', 'APPROVED', 'PAID', 'CANCELLED');

create table padrinhos (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,78}[a-z0-9]$'),
  name text not null check (char_length(trim(name)) between 2 and 120),
  description text, whatsapp text not null, email text, website text, logo_url text,
  status user_status not null default 'ACTIVE',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz,
  created_by uuid references auth.users(id), updated_by uuid references auth.users(id)
);

create table motoristas (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique, padrinho_id uuid not null references padrinhos(id),
  name text not null, vehicle_description text not null, vehicle_photo_url text,
  whatsapp text not null, email text, website text, category service_category not null,
  status user_status not null default 'ACTIVE',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz,
  created_by uuid references auth.users(id), updated_by uuid references auth.users(id)
);

create table servicos (
  id uuid primary key default gen_random_uuid(), padrinho_id uuid not null references padrinhos(id),
  name text not null, description text, category service_category not null, price_amount_cents integer,
  price_currency char(3) not null default 'BRL', whatsapp text, image_url text,
  sort_order integer not null default 0, status user_status not null default 'ACTIVE',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz,
  check (price_amount_cents is null or price_amount_cents >= 0), check (price_currency = 'BRL')
);

create table qr_links (
  id uuid primary key default gen_random_uuid(), motorista_id uuid not null references motoristas(id), padrinho_id uuid not null references padrinhos(id),
  kind text not null check (kind in ('PASSENGER', 'SHOWCASE')), token_hash text not null unique,
  token_version smallint not null default 1, expires_at timestamptz, revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table indicacoes (
  id uuid primary key default gen_random_uuid(), token_hash text unique, origin passenger_origin not null,
  padrinho_id uuid not null references padrinhos(id), motorista_id uuid references motoristas(id),
  passageiro_id uuid, service_id uuid references servicos(id),
  status referral_status not null default 'CAPTURED', captured_at timestamptz not null default now(),
  converted_at timestamptz, metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz
);

create table passageiros (
  id uuid primary key default gen_random_uuid(), name text not null, whatsapp text not null, email text,
  origin passenger_origin not null, padrinho_id uuid references padrinhos(id), motorista_id uuid references motoristas(id),
  referral_id uuid references indicacoes(id), service_id uuid references servicos(id), consent_at timestamptz not null,
  status user_status not null default 'ACTIVE', created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz
);

create table recompensas (
  id uuid primary key default gen_random_uuid(), indicacao_id uuid not null references indicacoes(id),
  beneficiary_type text not null check (beneficiary_type in ('PADRINHO','MOTORISTA','PASSAGEIRO')),
  beneficiary_id uuid not null, type reward_type not null, amount_cents integer, currency char(3) default 'BRL',
  status reward_status not null default 'PENDING', paid_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz
);
```

> Em PostgreSQL, a referência circular entre `passageiros` e `indicacoes` deve ser criada em duas etapas: criar `passageiros` sem `referral_id`, criar `indicacoes`, e então `alter table passageiros add constraint ... foreign key (referral_id) references indicacoes(id)`.

Índices obrigatórios:

```sql
create index motoristas_padrinho_active_idx on motoristas (padrinho_id, status) where deleted_at is null;
create index servicos_padrinho_active_order_idx on servicos (padrinho_id, status, sort_order) where deleted_at is null;
create index passageiros_motorista_created_idx on passageiros (motorista_id, created_at desc) where deleted_at is null;
create index passageiros_padrinho_created_idx on passageiros (padrinho_id, created_at desc) where deleted_at is null;
create index indicacoes_status_created_idx on indicacoes (status, created_at desc) where deleted_at is null;
create index indicacoes_motorista_idx on indicacoes (motorista_id, created_at desc) where deleted_at is null;
create index qr_links_motorista_kind_idx on qr_links (motorista_id, kind) where revoked_at is null;
create unique index passageiros_whatsapp_padrinho_unique on passageiros (whatsapp, padrinho_id) where deleted_at is null;
```

RLS: leitura pública somente de padrinhos/motoristas/serviços `ACTIVE` e não deletados; escrita administrativa somente por role autenticada autorizada; `POST /passageiros` público não deve ser implementado como `insert` direto do cliente Supabase, e sim por Edge Function/servidor que valida token e aplica rate limit.

## 8. Exemplos dos fluxos principais

### 8.1 Criar padrinho

```bash
curl -X POST https://api.motorworking.app/api/padrinhos \
  -H 'Authorization: Bearer <token>' -H 'Content-Type: application/json' \
  -d '{"name":"Casa Verde Saúde","description":"Atendimento local","whatsapp":"5511999998888","email":"contato@casaverde.example"}'
```

```json
{
  "id":"9b8d4e2a-5b57-4d1c-9c61-1f14cbcc2f0f","slug":"casa-verde-saude","name":"Casa Verde Saúde",
  "description":"Atendimento local","whatsapp":"5511999998888","email":"contato@casaverde.example",
  "website":null,"logoUrl":null,"status":"ACTIVE","createdAt":"2026-12-02T22:00:00Z","updatedAt":"2026-12-02T22:00:00Z","deletedAt":null,"createdBy":null,"updatedBy":null
}
```

### 8.2 Cadastrar motorista e gerar dois QR links

```bash
curl -X POST https://api.motorworking.app/api/motoristas \
  -H 'Authorization: Bearer <token>' -H 'Content-Type: application/json' \
  -d '{"name":"João da Silva","padrinhoId":"9b8d4e2a-5b57-4d1c-9c61-1f14cbcc2f0f","vehicleDescription":"Onix branco · ABC-1234","whatsapp":"5511991112233","category":"TRANSPORTE"}'
```

Resposta `201` inclui `qrLinks`:

```json
{
  "id":"0a0f8d4e-8f1b-4fa9-a1a4-4ad3bd0fdd02","slug":"joao-da-silva","name":"João da Silva",
  "padrinhoId":"9b8d4e2a-5b57-4d1c-9c61-1f14cbcc2f0f","vehicleDescription":"Onix branco · ABC-1234",
  "vehiclePhotoUrl":null,"whatsapp":"5511991112233","email":null,"website":null,"category":"TRANSPORTE","status":"ACTIVE",
  "qrLinks":{"passenger":"https://motorworking.app/cadastro-passageiro?t=eyJ...&origem=qr","showcase":"https://motorworking.app/vitrine/casa-verde-saude?ref=eyJ...&origem=qr"},
  "createdAt":"2026-12-02T22:01:00Z","updatedAt":"2026-12-02T22:01:00Z","deletedAt":null,"createdBy":null,"updatedBy":null
}
```

### 8.3 Cadastro do passageiro via QR 1

```bash
curl -X POST https://api.motorworking.app/api/passageiros \
  -H 'Content-Type: application/json' -H 'Idempotency-Key: 5f6c3c44-8d26-4a4d-bb2e-3f8b0dbb8c17' \
  -d '{"name":"Maria Oliveira","whatsapp":"5511987654321","email":"maria@example.com","origin":"QR","referralToken":"eyJ...","consent":{"marketing":false,"at":"2026-12-02T22:03:00Z"}}'
```

Resposta `201` retorna passageiro já vinculado e cria a indicação `CAPTURED`:

```json
{
  "id":"d36b7a3a-f311-4fb5-95a3-5f5a2e0a3f4e","name":"Maria Oliveira","whatsapp":"5511987654321","email":"maria@example.com",
  "origin":"QR","padrinhoId":"9b8d4e2a-5b57-4d1c-9c61-1f14cbcc2f0f","motoristaId":"0a0f8d4e-8f1b-4fa9-a1a4-4ad3bd0fdd02","referralId":"a6e2f6de-0db3-4a1e-ae5d-8750f3ee98ca","serviceId":null,"consentAt":"2026-12-02T22:03:00Z","status":"ACTIVE","createdAt":"2026-12-02T22:03:00Z","updatedAt":"2026-12-02T22:03:00Z","deletedAt":null
}
```

### 8.4 Listar vitrine do padrinho

```bash
curl 'https://api.motorworking.app/api/servicos?padrinhoId=9b8d4e2a-5b57-4d1c-9c61-1f14cbcc2f0f&page=1&pageSize=20&sortBy=sortOrder&sortOrder=ASC'
```

```json
{"data":[{"id":"a1111111-1111-4111-8111-111111111111","padrinhoId":"9b8d4e2a-5b57-4d1c-9c61-1f14cbcc2f0f","name":"Studio Pixel","description":"Criação de sites e identidade visual","category":"TECNOLOGIA","price":null,"whatsapp":null,"imageUrl":null,"sortOrder":0,"status":"ACTIVE","createdAt":"2026-12-02T22:04:00Z","updatedAt":"2026-12-02T22:04:00Z","deletedAt":null}],"meta":{"page":1,"pageSize":20,"total":1,"totalPages":1,"hasNext":false}}
```

### 8.5 Marcar conversão e recompensas

```bash
curl -X PATCH https://api.motorworking.app/api/indicacoes/a6e2f6de-0db3-4a1e-ae5d-8750f3ee98ca/status \
  -H 'Authorization: Bearer <token>' -H 'Content-Type: application/json' \
  -d '{"status":"CONVERTED","note":"Primeiro atendimento confirmado"}'
```

O backend responde `200` com `status: "CONVERTED"` e cria, na mesma transação, recompensas pendentes para padrinho (comissão), motorista (reconhecimento) e passageiro (bônus de entrada), conforme a configuração comercial vigente. Não aceitar `amountCents` de recompensa vindo do cliente.

### 8.6 Erro de validação

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json
```

```json
{
  "error": {
    "code":"VALIDATION_ERROR",
    "message":"Revise os campos enviados.",
    "details":{"issues":[{"path":"padrinhoId","message":"Informe um UUID válido.","code":"invalid_uuid"}]},
    "requestId":"b6f5d7e4-49a5-4c8e-90bb-c3f5fb8d5a10"
  }
}
```

## 9. Idempotência, observabilidade e evolução

- `POST /passageiros`, `POST /indicacoes` e transições de status aceitam `Idempotency-Key` (UUID, 1–128 chars), armazenada por 24 h; mesma chave + payload diferente retorna `409 INVALID_STATE`.
- Migrações são versionadas e backward-compatible. Adicionar campos como opcionais antes de torná-los obrigatórios; nunca renomear um campo em silêncio.
- Rotas quebradoras recebem `/api/v2`; a versão atual é `/api/v1` implícita no prefixo `/api`.
- Logs estruturados contêm `requestId`, rota, status, duração e código de erro; redigir PII. Métricas mínimas: latência p95, erros por código, cadastros por `origin`, conversão por motorista/padrinho e recompensas pendentes.
- `GET /api/health` retorna `200 {"status":"ok","version":"1.0"}` sem dados de negócio; falha de banco retorna `503` no health check profundo interno.
