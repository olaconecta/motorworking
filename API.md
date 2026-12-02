# motorWorking API v1

API oficial da rede de indicação **padrinho → motorista → passageiro**.

Base URL: `https://api.motorworking.com.br/v1`

## Arquitetura da rede

```text
PRESTADOR/PADRINHO ──(indica)──▶ MOTORISTA ──(indica)──▶ PASSAGEIRO
       │                                                  │
       ├─ ganha comissão por conversão                    ├─ foi indicado pelo motorista X
       ├─ cadastra serviços na vitrine                     └─ escaneia QR no carro
       └─ vê métricas de indicações por motorista
```

Origens de entrada: `QR_MOTORISTA`, `MOTORISTA_INDICOU`, `MARKETING`, `PADRINHO_INDICOU`.

## Contratos TypeScript

```typescript
type SERVICE_CATEGORY = "TAXI" | "DELIVERY" | "SAUDE" | "EDUCACAO" | "OUTRO";
type PLANO = "FREE" | "STARTER" | "PRO" | "ENTERPRISE";
type DRIVER_STATUS = "ATIVO" | "BLOQUEADO" | "CANCELADO";
type ORIGEM_PASSAGEIRO = "QR_MOTORISTA" | "MOTORISTA_INDICOU" | "MARKETING" | "PADRINHO_INDICOU";

interface Prestador {
  id: string; nome: string; cnpj?: string; contato_email: string; contato_whatsapp: string;
  categoria: SERVICE_CATEGORY; descricao?: string; plano: PLANO;
  taxa_comissao_percentual: number; ativo: boolean; createdAt: string; updatedAt: string;
}
interface CreatePrestadorInput {
  nome: string; contato_email: string; contato_whatsapp: string; categoria: SERVICE_CATEGORY;
  plano?: PLANO; taxa_comissao_percentual?: number; descricao?: string;
}
interface UpdatePrestadorInput {
  nome?: string; contato_email?: string; contato_whatsapp?: string; categoria?: SERVICE_CATEGORY;
  descricao?: string; taxa_comissao_percentual?: number; ativo?: boolean;
}

interface Motorista {
  id: string; nome: string; cpf?: string; contato_whatsapp: string;
  veiculo_marca: string; veiculo_modelo: string; veiculo_ano?: number; veiculo_cor?: string;
  cidade: string; estado: string; padrinho_id: string; status: DRIVER_STATUS;
  qr1_url: string; qr2_url: string; foto_url?: string; createdAt: string; updatedAt: string;
}
interface CreateMotoristaInput {
  nome: string; contato_whatsapp: string; veiculo_marca: string; veiculo_modelo: string;
  cidade: string; estado: string; padrinho_id: string; foto_url?: string;
}
interface UpdateMotoristaInput {
  nome?: string; contato_whatsapp?: string; veiculo_marca?: string; veiculo_modelo?: string;
  veiculo_ano?: number; veiculo_cor?: string; cidade?: string; estado?: string;
  padrinho_id?: string; status?: DRIVER_STATUS;
}

interface Passageiro {
  id: string; nome: string; whatsapp: string; origem: ORIGEM_PASSAGEIRO;
  motorista_id: string; padrinho_id: string; convertido: boolean; convertidoEm?: string;
  nota_interna?: string; createdAt: string; updatedAt: string;
}
interface CreatePassageiroInput {
  nome: string; whatsapp: string; origem: ORIGEM_PASSAGEIRO; motorista_id: string; padrinho_id: string;
}

interface Servico {
  id: string; padrinho_id: string; nome: string; descricao?: string;
  preco_minimo?: number; preco_maximo?: number; disponivel: boolean; destaque?: boolean;
  createdAt: string; updatedAt: string;
}
interface CreateServicoInput {
  padrinho_id: string; nome: string; descricao?: string; preco_minimo?: number;
  preco_maximo?: number; disponivel?: boolean;
}

interface Indicacao {
  id: string; passageiro_id: string; motorista_id: string; padrinho_id: string;
  origem: ORIGEM_PASSAGEIRO; convertida: boolean; comissao_valor?: number;
  comissao_data?: string; nota?: string; createdAt: string;
}
```

## Endpoints REST

Todas as listas são paginadas com `page=1&pageSize=20` (indicações usam `pageSize=50`). DELETE é soft-delete e idempotente (204 mesmo se já removido).

### Prestadores

| Método | Rota | Descrição |
|---|---|---|
| GET | `/prestadores` | Listar (`cidade`, `categoria`, `ativo`, `search`) |
| POST | `/prestadores` | Criar |
| GET | `/prestadores/:id` | Detalhes |
| PATCH | `/prestadores/:id` | Atualizar parcialmente |
| DELETE | `/prestadores/:id` | Soft-delete |

### Motoristas

| Método | Rota | Descrição |
|---|---|---|
| GET | `/motoristas` | Listar (`padrinho_id`, `cidade`, `estado`, `status`, `busca`) |
| POST | `/motoristas` | Criar |
| GET | `/motoristas/:id` | Detalhes |
| PATCH | `/motoristas/:id` | Atualizar |
| DELETE | `/motoristas/:id` | Soft-delete |
| GET | `/motoristas/:id/qr-codes` | Retornar URLs dos adesivos |

### Passageiros

| Método | Rota | Descrição |
|---|---|---|
| POST | `/passageiros` | Captura principal via QR |
| GET | `/passageiros` | Listar (`motorista_id`, `padrinho_id`, `origem`, `convertido`, `dataDesde`, `dataAte`) |
| GET | `/passageiros/:id` | Detalhes |
| PATCH | `/passageiros/:id` | Converter/adicionar notas |
| DELETE | `/passageiros/:id` | Soft-delete |

### Serviços

| Método | Rota | Descrição |
|---|---|---|
| GET | `/servicos` | Listar (`padrinho_id`, `categoria`, `disponivel`) |
| POST | `/servicos` | Criar (padrinho autenticado) |
| GET | `/servicos/:id` | Detalhes |
| PATCH | `/servicos/:id` | Atualizar |
| DELETE | `/servicos/:id` | Soft-delete |

### Indicações e autenticação

| Método | Rota | Descrição |
|---|---|---|
| GET | `/indicacoes` | Rastreamento com `padrinho_id`, `motorista_id`, `convertido`, datas |
| GET | `/indicacoes/:id` | Detalhe |
| POST | `/auth/login` | Login por WhatsApp OTP |
| POST | `/auth/send-code` | Enviar código de 6 dígitos |
| POST | `/auth/verify` | Validar OTP e emitir JWT |

## Formato de erro

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Dados inválidos na requisição",
    "details": [
      { "field": "whatsapp", "issue": "formato inválido" },
      { "field": "padrinho_id", "issue": "não existe" }
    ]
  }
}
```

| HTTP | Código | Significado |
|---:|---|---|
| 400 | `BAD_REQUEST` | JSON malformado |
| 401 | `UNAUTHORIZED` | Token ausente/inválido |
| 403 | `FORBIDDEN` | Sem permissão |
| 404 | `NOT_FOUND` | Recurso inexistente |
| 409 | `CONFLICT` | Duplicidade |
| 422 | `VALIDATION_ERROR` | Campos inválidos |
| 429 | `RATE_LIMIT` | Muitas requisições |
| 500 | `INTERNAL_ERROR` | Erro inesperado |

## Esquema SQL (Supabase PostgreSQL)

```sql
create extension if not exists pgcrypto;
create table prestadores (
 id uuid primary key default gen_random_uuid(), nome varchar(100) not null, cnpj varchar(20) unique,
 contato_email varchar(255) not null, contato_whatsapp varchar(30) not null,
 categoria varchar(20) not null check (categoria in ('TAXI','DELIVERY','SAUDE','EDUCACAO','OUTRO')),
 descricao text, plano varchar(20) not null default 'FREE' check (plano in ('FREE','STARTER','PRO','ENTERPRISE')),
 taxa_comissao_percentual numeric(5,2) not null default 10 check (taxa_comissao_percentual between 0 and 100),
 ativo boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table motoristas (
 id uuid primary key default gen_random_uuid(), nome varchar(100) not null, cpf varchar(20) unique,
 contato_whatsapp varchar(30) not null, veiculo_marca varchar(50) not null, veiculo_modelo varchar(50) not null,
 veiculo_ano smallint check (veiculo_ano between 1900 and extract(year from now()) + 1), veiculo_cor varchar(30),
 cidade varchar(100) not null, estado char(2) not null, padrinho_id uuid not null references prestadores(id) on delete restrict,
 status varchar(20) not null default 'ATIVO' check (status in ('ATIVO','BLOQUEADO','CANCELADO')),
 qr1_url text not null, qr2_url text not null, foto_url text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table passageiros (
 id uuid primary key default gen_random_uuid(), nome varchar(100) not null, whatsapp varchar(30) not null,
 origem varchar(30) not null check (origem in ('QR_MOTORISTA','MOTORISTA_INDICOU','MARKETING','PADRINHO_INDICOU')),
 motorista_id uuid not null references motoristas(id) on delete cascade, padrinho_id uuid not null references prestadores(id) on delete cascade,
 convertido boolean not null default false, convertido_em timestamptz, nota_interna text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (whatsapp, motorista_id)
);
create table servicos (
 id uuid primary key default gen_random_uuid(), padrinho_id uuid not null references prestadores(id) on delete cascade,
 nome varchar(100) not null, descricao text, preco_minimo bigint check (preco_minimo >= 0),
 preco_maximo bigint check (preco_maximo >= preco_minimo), disponivel boolean not null default true,
 destaque boolean not null default false, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table indicacoes (
 id uuid primary key default gen_random_uuid(), passageiro_id uuid not null references passageiros(id) on delete cascade,
 motorista_id uuid not null references motoristas(id) on delete cascade, padrinho_id uuid not null references prestadores(id) on delete cascade,
 origem varchar(30) not null, convertida boolean not null default false, comissao_valor bigint check (comissao_valor >= 0),
 comissao_data timestamptz, nota text, created_at timestamptz not null default now()
);
create index idx_motoristas_padrinho on motoristas(padrinho_id);
create index idx_motoristas_status on motoristas(status);
create index idx_passageiros_motorista on passageiros(motorista_id);
create index idx_passageiros_padrinho on passageiros(padrinho_id);
create index idx_servicos_padrinho on servicos(padrinho_id);
create index idx_indicacoes_padrinho on indicacoes(padrinho_id);
create index idx_indicacoes_created on indicacoes(created_at desc);
```

## Padrão dos QR Codes

**QR1 — cadastro do passageiro**
`https://app.motorworking.com.br/register?m={motorista_slug}&p={padrinho_slug}&o=QR_MOTORISTA`

Exemplo: `https://app.motorworking.com.br/register?m=joao-silva&p=casa-verde-saude&o=QR_MOTORISTA`

**QR2 — vitrine do padrinho**
`https://app.motorworking.com.br/services?m={motorista_slug}&p={padrinho_slug}`

Exemplo: `https://app.motorworking.com.br/services?m=joao-silva&p=casa-verde-saude`

```typescript
const slug = toSlug(`${motorista.nome}-${motorista.cidade}`);
const base = "https://app.motorworking.com.br";
const qr1Url = `${base}/register?m=${slug}&p=${motorista.padrinhoId}&o=QR_MOTORISTA`;
const qr2Url = `${base}/services?m=${slug}&p=${motorista.padrinhoId}`;
```

## Validação nas bordas

Handlers validam com schema (ex.: Zod); o domínio interno confia nos tipos. `whatsapp` usa `/^\+?[1-9]\d{7,15}$/`; email segue RFC 5322; IDs precisam existir e estar ativos; estado é UF válida; nomes são trim/sanitize entre 2 e 100 caracteres; comissão fica entre 0 e 100; preços são centavos não negativos e máximo ≥ mínimo.

```typescript
async function criarPassageiro(req, res) {
  const result = CreatePassageiroSchema.safeParse(req.body);
  if (!result.success) return res.status(422).json({ error: {
    code: "VALIDATION_ERROR", message: "Dados inválidos para cadastro de passageiro",
    details: result.error.flatten().fieldErrors
  }});
  const { motorista_id, padrinho_id } = result.data;
  const [motorista, padrinho] = await Promise.all([
    db.query("select id from motoristas where id = $1 and status = 'ATIVO'", [motorista_id]),
    db.query("select id from prestadores where id = $1 and ativo = true", [padrinho_id])
  ]);
  if (!motorista || !padrinho) return res.status(404).json({ error: {
    code: "NOT_FOUND", message: "Motorista ou padrinho não encontrado ou inativo"
  }});
  return res.status(201).json(await db.insertPassageiro(result.data));
}
```

## Exemplos práticos de curl

```bash
curl -X POST https://api.motorworking.com.br/v1/motoristas \
  -H "Content-Type: application/json" \
  -d '{"nome":"João da Silva","contato_whatsapp":"+5511999999999","veiculo_marca":"Toyota","veiculo_modelo":"Corolla","cidade":"São Paulo","estado":"SP","padrinho_id":"a1b2c3d4-e5f6-7890-abcd-ef1234567890"}'

curl -X POST https://api.motorworking.com.br/v1/passageiros \
  -H "Content-Type: application/json" \
  -d '{"nome":"Maria Oliveira","whatsapp":"+5511888887777","origem":"QR_MOTORISTA","motorista_id":"motorista-uuid","padrinho_id":"padrinho-uuid"}'

curl -X POST https://api.motorworking.com.br/v1/passageiros \
  -H "Content-Type: application/json" \
  -d '{"nome":"M","whatsapp":"12345","origem":"INVALID","motorista_id":"invalid","padrinho_id":"valid"}'
```

Checklist: contratos tipados, paginação, erros uniformes, validação nos handlers, QR determinístico, origem imutável, DELETE idempotente e índices nas colunas consultadas.
