# motorWorking — contrato oficial da API

**Versão:** 1.0 (contrato proposto)  
**Base URL:** `https://api.motorworking.com.br/v1`  
**Formato:** REST/JSON, UTF-8  
**Status da implementação:** o repositório atual é um MVP estático que usa `localStorage`; as rotas abaixo são o contrato-alvo para o backend. Onde não há implementação, a decisão está marcada como **Suposição**.

> Este arquivo é a fonte normativa do contrato. Os nomes dos campos, enums e limites abaixo preservam o briefing do motorWorking. A implementação pode adicionar campos de resposta, mas não deve renomear ou tornar obrigatórios campos existentes sem versionar a API.

## Sumário

1. [Visão e arquitetura](#1-visão-e-arquitetura)
2. [Convenções HTTP](#2-convenções-http)
3. [Contratos TypeScript](#3-contratos-typescript)
4. [Autenticação e autorização](#4-autenticação-e-autorização)
5. [Recursos e endpoints](#5-recursos-e-endpoints)
6. [QR codes e atribuição](#6-qr-codes-e-atribuição)
7. [Conversões e comissões](#7-conversões-e-comissões)
8. [Validação, erros e idempotência](#8-validação-erros-e-idempotência)
9. [Paginação, filtros e métricas](#9-paginação-filtros-e-métricas)
10. [Implementação atual e lacunas](#10-implementação-atual-e-lacunas)
11. [Fluxos executáveis](#11-fluxos-executáveis)

## 1. Visão e arquitetura

A rede tem três papéis e uma cadeia de atribuição:

```text
PRESTADOR/PADRINHO ── indica ──> MOTORISTA ── indica ──> PASSAGEIRO
       │                              │                    │
       ├─ cadastra serviços            ├─ recebe QR1/QR2     └─ pode converter em lead/venda
       ├─ define taxa de comissão       └─ origina a indicação
       └─ acompanha métricas
```

- **Prestador/Padrinho:** empresa ou profissional dono da vitrine. `padrinho_id` referencia `prestadores.id`.
- **Motorista:** pessoa que divulga a vitrine no carro e faz a indicação. Cada motorista tem um `padrinho_id` obrigatório.
- **Passageiro:** lead captado por QR, indicação presencial, marketing ou indicação direta do padrinho.
- **Indicação:** registro auditável que liga passageiro, motorista, padrinho, origem, conversão e comissão.

### Origens permitidas

| Origem | Quando usar | Atribuição esperada |
|---|---|---|
| `QR_MOTORISTA` | passageiro escaneou o QR1 do carro | motorista e padrinho vêm do token QR assinado |
| `MOTORISTA_INDICOU` | motorista indicou presencialmente | `motorista_id` e `padrinho_id` são obrigatórios |
| `MARKETING` | tráfego pago ou orgânico sem indicação pessoal | motorista/padrinho podem ser nulos no contrato de captação; se houver campanha atribuída, o backend registra a campanha |
| `PADRINHO_INDICOU` | padrinho indicou diretamente | `padrinho_id` é obrigatório; `motorista_id` pode ser nulo |

**Regra de atribuição:** a origem é imutável após a criação. Para `QR_MOTORISTA`, o cliente não escolhe livremente IDs: o backend valida o token e deriva o par motorista/padrinho. O vínculo vigente no momento da captura é o vínculo usado para a indicação.

## 2. Convenções HTTP

- `Content-Type: application/json` em requisições com corpo; `Accept: application/json`.
- IDs são UUID v4. Datas são ISO 8601 com timezone, preferencialmente UTC (`2026-12-02T22:03:00Z`).
- Os nomes de campos do contrato são normativos e podem combinar `snake_case` (por exemplo, `padrinho_id`) com `camelCase` nos timestamps (`createdAt`, `updatedAt`, `paidAt`), conforme os contratos abaixo. **Suposição de serialização:** manter exatamente esses nomes na API; se a implementação usar `created_at` no banco, o adaptador converte apenas na borda.
- Valores monetários são inteiros em centavos de BRL (`comissao_valor`, `preco_minimo`, `preco_maximo`); não usar ponto flutuante para dinheiro.
- `X-Request-Id` pode ser enviado; o servidor o devolve. Se ausente, gera UUID.
- `DELETE` é soft delete e idempotente: retorna `204` também quando o recurso já estiver inativo.
- Operações administrativas exigem autenticação Bearer. Captura pública via QR usa token/IP.

### Resposta de coleção

```typescript
interface PageMeta {
  page: number; pageSize: number; total: number; totalPages: number; hasNext: boolean;
}
interface ListResponse<T> { data: T[]; meta: PageMeta; }
```

`page` começa em 1; `pageSize` padrão 20 e máximo 100; `total` é o total após filtros.

## 3. Contratos TypeScript

### 3.1 Prestador

```typescript
interface Prestador {
  id: string;                         // UUID v4
  nome: string;                       // razão social / nome fantasia
  cnpj?: string;                      // CNPJ ou CPF, para comissões
  contato_email: string;              // RFC 5322
  contato_whatsapp: string;           // telefone internacional E.164
  categoria: SERVICE_CATEGORY;
  descricao?: string;                 // breve descrição
  plano: PLANO;
  taxa_comissao_percentual: number;  // 0..100, definida pelo padrinho
  ativo: boolean;
  createdAt: string;                  // ISO 8601
  updatedAt: string;                  // ISO 8601
}

type SERVICE_CATEGORY = "TAXI" | "DELIVERY" | "SAUDE" | "EDUCACAO" | "OUTRO";
type PLANO = "FREE" | "STARTER" | "PRO" | "ENTERPRISE";

interface CreatePrestadorInput {
  nome: string;                       // máximo 100 caracteres
  contato_email: string;              // email válido
  contato_whatsapp: string;           // formato internacional E.164
  categoria: SERVICE_CATEGORY;
  plano?: PLANO;                      // default "FREE"
  taxa_comissao_percentual?: number;  // default 10
  descricao?: string;                 // máximo 500 caracteres
}

interface UpdatePrestadorInput {
  nome?: string;
  contato_email?: string;
  contato_whatsapp?: string;
  categoria?: SERVICE_CATEGORY;
  descricao?: string;
  taxa_comissao_percentual?: number;
  ativo?: boolean;
}
```

`id`, `cnpj`, plano, taxa e timestamps são de resposta. CNPJ/CPF, quando informado, é único entre prestadores ativos.

### 3.2 Motorista

```typescript
interface Motorista {
  id: string;                    // UUID v4
  nome: string;                  // nome completo
  cpf?: string;                  // identificação/comissão
  contato_whatsapp: string;      // telefone internacional E.164
  veiculo_marca: string;
  veiculo_modelo: string;
  veiculo_ano?: number;
  veiculo_cor?: string;
  cidade: string;                // cidade de atuação
  estado: string;                // sigla UF, por exemplo "SP"
  padrinho_id: string;           // FK -> prestadores.id, OBRIGATÓRIO
  status: DRIVER_STATUS;
  qr1_url: string;               // QR1: cadastro do passageiro
  qr2_url: string;               // QR2: vitrine
  foto_url?: string;
  createdAt: string;
  updatedAt: string;
}

type DRIVER_STATUS = "ATIVO" | "BLOQUEADO" | "CANCELADO";

interface CreateMotoristaInput {
  nome: string;                  // mínimo 3, máximo 100
  contato_whatsapp: string;      // formato E.164
  veiculo_marca: string;
  veiculo_modelo: string;
  cidade: string;                // mínimo 2 caracteres
  estado: string;                // exatamente 2 letras e compatível com cidade
  padrinho_id: string;           // UUID de prestador existente
  foto_url?: string;
}

interface UpdateMotoristaInput {
  nome?: string;
  contato_whatsapp?: string;
  veiculo_marca?: string;
  veiculo_modelo?: string;
  veiculo_ano?: number;
  veiculo_cor?: string;
  cidade?: string;
  estado?: string;
  padrinho_id?: string;          // mudança auditada de padrinho
  status?: DRIVER_STATUS;
}
```

`padrinho_id` é obrigatório na criação e nunca pode apontar para prestador inexistente/inativo. Estado deve ser uma UF brasileira válida; a combinação `cidade` + `estado` deve ser confirmada pelo catálogo geográfico adotado pelo backend (**Suposição: IBGE ou catálogo equivalente**).

### 3.3 Passageiro

```typescript
interface Passageiro {
  id: string;
  nome: string;
  whatsapp: string;
  origem: ORIGEM_PASSAGEIRO;
  motorista_id: string;          // FK -> motoristas.id (quem indicou)
  padrinho_id: string;           // FK -> prestadores.id (serviço indicado)
  convertido: boolean;
  convertidoEm?: string;
  nota_interna?: string;
  createdAt: string;
  updatedAt: string;
}

type ORIGEM_PASSAGEIRO =
  | "QR_MOTORISTA"
  | "MOTORISTA_INDICOU"
  | "MARKETING"
  | "PADRINHO_INDICOU";

interface CreatePassageiroInput {
  nome: string;              // mínimo 2, máximo 100
  whatsapp: string;          // formato internacional E.164
  origem: ORIGEM_PASSAGEIRO;
  motorista_id: string;      // vem do token/indicação
  padrinho_id: string;       // vem do token/indicação
}
```

O briefing torna os dois IDs obrigatórios no input. Para `MARKETING` ou `PADRINHO_INDICOU`, em que não exista motorista, a lacuna é resolvida por **Suposição de contrato**: enviar `motorista_id: null` seria uma extensão futura incompatível com a interface acima; até a versão 1, a implementação deve usar um motorista técnico/campanha ou rejeitar a captura sem vínculo com `422 BUSINESS_RULE_VIOLATION`. Não inventar um campo alternativo silenciosamente.

### 3.4 Serviço e indicação

```typescript
interface Servico {
  id: string;
  padrinho_id: string;
  nome: string;
  descricao?: string;
  preco_minimo?: number;     // centavos BRL
  preco_maximo?: number;     // centavos BRL
  disponivel: boolean;
  destaque?: boolean;
  createdAt: string;
  updatedAt: string;
}

interface CreateServicoInput {
  padrinho_id: string;
  nome: string;               // mínimo 2, máximo 100
  descricao?: string;         // máximo 500
  preco_minimo?: number;      // >= 0
  preco_maximo?: number;      // >= preco_minimo
  disponivel?: boolean;       // default true
}

interface Indicacao {
  id: string;
  passageiro_id: string;
  motorista_id: string;
  padrinho_id: string;
  origem: ORIGEM_PASSAGEIRO;
  convertida: boolean;
  comissao_valor?: number;    // centavos BRL
  comissao_data?: string;     // ISO 8601
  nota?: string;
  createdAt: string;
}
```

## 4. Autenticação e autorização

**Suposição:** o backend usa JWT emitido pelo login OTP de WhatsApp. A API não recebe nem armazena senha.

```text
POST /v1/auth/send-code  { "whatsapp": "+5511999999999" }
POST /v1/auth/verify     { "whatsapp": "+5511999999999", "code": "123456" }
POST /v1/auth/login      alias de send-code/verify conforme implementação
```

- Prestador administra o próprio perfil, serviços, motoristas vinculados e métricas.
- Motorista consulta a própria indicação e QR; não altera comissão nem atribuição histórica.
- Passageiro pode enviar cadastro público pelo QR; leitura de dados administrativos exige token.
- `403 FORBIDDEN` quando o JWT é válido, mas o recurso não pertence ao usuário.
- JWT, OTP e credenciais nunca aparecem em logs ou exemplos reais.

## 5. Recursos e endpoints

Todas as rotas abaixo têm prefixo `/v1`. Os nomes dos parâmetros seguem os contratos (`padrinho_id`, `motorista_id` etc.).

### 5.1 Prestadores

| Método e rota | Corpo/query | Sucesso |
|---|---|---|
| `GET /prestadores` | `page`, `pageSize`, `categoria`, `ativo`, `search` | `200 ListResponse<Prestador>` |
| `POST /prestadores` | `CreatePrestadorInput` | `201 Prestador` |
| `GET /prestadores/:id` | — | `200 Prestador` |
| `PATCH /prestadores/:id` | `UpdatePrestadorInput` | `200 Prestador` |
| `DELETE /prestadores/:id` | — | `204` (soft delete) |
| `GET /prestadores/:id/metricas` | período e filtros de métrica | `200 MetricasResponse` |

`POST`, `PATCH` e `DELETE` são administrativos. `categoria`, `ativo` e `search` são filtros; `search` procura nome/CNPJ.

### 5.2 Motoristas

| Método e rota | Corpo/query | Sucesso |
|---|---|---|
| `GET /motoristas` | `page`, `pageSize`, `padrinho_id`, `cidade`, `estado`, `status`, `search` | `200 ListResponse<Motorista>` |
| `POST /motoristas` | `CreateMotoristaInput` | `201 Motorista` |
| `GET /motoristas/:id` | — | `200 Motorista` |
| `PATCH /motoristas/:id` | `UpdateMotoristaInput` | `200 Motorista` |
| `DELETE /motoristas/:id` | — | `204` |
| `GET /motoristas/:id/qr-codes` | — | `200 { qr1_url, qr2_url }` |
| `POST /motoristas/:id/qr-codes/rotate` | `{}` | `201 { qr1_url, qr2_url }` |
| `GET /motoristas/:id/metricas` | período | `200 MetricasResponse` |

Rotacionar QR revoga o token anterior; históricos já capturados não mudam de atribuição.

### 5.3 Passageiros

| Método e rota | Corpo/query | Sucesso |
|---|---|---|
| `GET /passageiros` | `page`, `pageSize`, `motorista_id`, `padrinho_id`, `origem`, `convertido`, `dataDesde`, `dataAte` | `200 ListResponse<Passageiro>` |
| `POST /passageiros` | `CreatePassageiroInput` + token QR quando aplicável | `201 Passageiro` |
| `GET /passageiros/:id` | — | `200 Passageiro` |
| `PATCH /passageiros/:id` | `nome`, `whatsapp`, `nota_interna`, `convertido` | `200 Passageiro` |
| `DELETE /passageiros/:id` | — | `204` |

O `POST` público é rate-limited e gera também uma `Indicacao` auditável. `convertido` não deve ser alterado diretamente por cliente público.

### 5.4 Vitrine e serviços

| Método e rota | Corpo/query | Sucesso |
|---|---|---|
| `GET /servicos` | `padrinho_id` obrigatório; `disponivel`, `destaque`, paginação | `200 ListResponse<Servico>` |
| `POST /servicos` | `CreateServicoInput` | `201 Servico` |
| `GET /servicos/:id` | — | `200 Servico` |
| `PATCH /servicos/:id` | campos de `Servico` | `200 Servico` |
| `DELETE /servicos/:id` | — | `204` |
| `GET /vitrines/:padrinho_id` | `motorista_id` opcional | `200 { prestador, servicos }` |

A vitrine pública só expõe prestador ativo e serviços `disponivel=true`; alterações exigem autorização do padrinho.

### 5.5 Indicações, conversões e comissões

| Método e rota | Corpo/query | Sucesso |
|---|---|---|
| `GET /indicacoes` | `page`, `pageSize`, `padrinho_id`, `motorista_id`, `origem`, `convertida`, `dataDesde`, `dataAte` | `200 ListResponse<Indicacao>` |
| `POST /indicacoes` | `{ passageiro_id, motorista_id, padrinho_id, origem, nota? }` | `201 Indicacao` |
| `GET /indicacoes/:id` | — | `200 Indicacao` |
| `POST /indicacoes/:id/conversao` | `{ valor_venda_centavos, nota? }` | `200 Indicacao` |
| `GET /indicacoes/:id/comissao` | — | `200 Comissao` |
| `GET /comissoes` | `padrinho_id`, `motorista_id`, `status`, período, paginação | `200 ListResponse<Comissao>` |

**Suposição:** a resposta de comissão usa o formato abaixo; o valor nunca vem do cliente:

```typescript
interface Comissao {
  id: string; indicacao_id: string; padrinho_id: string; motorista_id: string;
  base_centavos: number; taxa_percentual: number; valor_centavos: number;
  status: "PENDENTE" | "APROVADA" | "PAGA" | "CANCELADA";
  createdAt: string; paidAt?: string;
}
```

### 5.6 Métricas

| Método e rota | Métricas |
|---|---|
| `GET /metricas` | agregados por padrinho, motorista, origem e período |
| `GET /metricas/motoristas/:id` | capturas, conversões, taxa, comissão e QR scans |
| `GET /metricas/prestadores/:id` | serviços, indicações, conversões, comissão e ranking de motoristas |

Resposta mínima:

```json
{
  "periodo": { "de": "2026-12-01", "ate": "2026-12-31" },
  "capturas": 42, "conversoes": 7, "taxa_conversao": 0.1667,
  "comissao_centavos": 35000,
  "por_origem": { "QR_MOTORISTA": 30, "MOTORISTA_INDICOU": 8, "MARKETING": 3, "PADRINHO_INDICOU": 1 }
}
```

## 6. QR codes e atribuição

### QR1 — cadastro

```text
https://app.motorworking.com.br/register?t=<token>&o=QR_MOTORISTA
```

O token é opaco, aleatório/assinado, não contém PII e aponta para um vínculo motorista/padrinho. O backend valida assinatura, expiração, revogação e status ativo antes de criar passageiro.

### QR2 — vitrine

```text
https://app.motorworking.com.br/services?p=<padrinho_id>&m=<motorista_id>&o=QR_MOTORISTA
```

QR2 é leitura pública. A conversão só recebe atribuição quando o token/IDs são conferidos contra o vínculo vigente; não confiar em query string isolada.

Regras: usar HTTPS e URL encoding; não usar UUID sequencial como segredo; token expirado retorna `400 INVALID_QR_TOKEN`; rotação não reescreve indicações históricas; leitura de QR pode ser métrica, mas não é conversão.

## 7. Conversões e comissões

1. Ao criar passageiro, o backend cria a indicação com `convertida=false`.
2. A indicação é atribuída ao padrinho e ao motorista derivados do vínculo/token, nunca ao valor sugerido pelo navegador.
3. Uma conversão exige confirmação administrativa (`POST /indicacoes/:id/conversao`) e `valor_venda_centavos >= 0`.
4. Comissão do padrinho é calculada como `round(valor_venda_centavos * taxa_comissao_percentual / 100)`. O arredondamento é para o centavo mais próximo, definido uma vez no backend.
5. A taxa usada é a taxa vigente no momento da conversão e deve ser armazenada na comissão; alteração posterior do prestador não recalcula o passado.
6. A atribuição padrão da comissão é ao padrinho (`padrinho_id`). **Suposição:** eventual reconhecimento ao motorista é uma regra comercial futura e não reduz a comissão do padrinho sem configuração explícita.
7. Conversão e criação da comissão são uma transação idempotente. Cancelamento estorna ou marca `CANCELADA`; nunca apaga o histórico.
8. Um passageiro não deve gerar duas comissões para a mesma indicação/serviço; duplicidade retorna o registro existente com a mesma `Idempotency-Key`.

## 8. Validação, erros e idempotência

Validação ocorre na borda (handler/schema) e no banco. Campos desconhecidos são rejeitados. Regras mínimas:

- UUID v4: formato hexadecimal padrão.
- ISO 8601: timestamp com timezone.
- WhatsApp: E.164, por exemplo `+5511999999999`, regex aproximada `^\+[1-9]\d{7,14}$`.
- Email válido; `nome` é trimado e respeita limites do contrato.
- `taxa_comissao_percentual` entre 0 e 100.
- `padrinho_id` deve existir e estar ativo; motorista deve estar `ATIVO` para nova atribuição.
- `estado` deve ser UF válida e combinar com `cidade`.
- `preco_minimo >= 0` e `preco_maximo >= preco_minimo`.

Formato único:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Revise os campos enviados.",
    "details": [{ "field": "padrinho_id", "issue": "UUID não existe" }],
    "requestId": "b6f5d7e4-49a5-4c8e-90bb-c3f5fb8d5a10"
  }
}
```

| HTTP | Código | Significado |
|---:|---|---|
| 400 | `BAD_REQUEST`, `INVALID_JSON`, `INVALID_QR_TOKEN` | requisição malformada/token inválido |
| 401 | `UNAUTHORIZED`, `TOKEN_EXPIRED` | autenticação ausente/inválida |
| 403 | `FORBIDDEN` | sem autorização para o recurso |
| 404 | `NOT_FOUND` | recurso inexistente/inativo |
| 409 | `DUPLICATE_RESOURCE`, `IDEMPOTENCY_CONFLICT` | unicidade ou chave reutilizada com payload diferente |
| 422 | `VALIDATION_ERROR`, `BUSINESS_RULE_VIOLATION` | campos válidos sintaticamente, regra de negócio inválida |
| 429 | `RATE_LIMITED` | limite excedido; inclui `Retry-After` |
| 500 | `INTERNAL_ERROR` | falha inesperada, sem stack/SQL na resposta |
| 503 | `SERVICE_UNAVAILABLE` | serviço/DB indisponível |

`POST /passageiros`, `POST /indicacoes`, rotação de QR e conversão aceitam `Idempotency-Key` (1–128 caracteres, retenção mínima de 24h). Mesma chave e mesmo payload devolvem a resposta original; mesma chave com payload diferente retorna `409`.

## 9. Paginação, filtros e métricas

Todas as coleções aceitam `page`, `pageSize`, `sortBy` allowlisted e `sortOrder=ASC|DESC`. Datas usam `dataDesde`/`dataAte` inclusivas e ISO 8601. Filtros de enum rejeitam valores desconhecidos com `400 INVALID_QUERY`. Nunca retornar PII além do necessário ao papel autenticado.

Métricas operacionais recomendadas: latência p95/p99, erros por código/status, cadastros por origem, QR scans, conversão por motorista/padrinho, comissão pendente/paga e uso por serviço. Logs carregam `requestId`, rota, status e duração; telefone, email, CPF e tokens são redigidos.

## 10. Implementação atual e lacunas

O README do repositório informa que o MVP atual não possui backend: perfis e cadastros ficam no `localStorage`, há seis perfis mock e QR via frontend. Portanto, nenhum endpoint acima deve ser tratado como já disponível em produção. A base URL, autenticação JWT/OTP, banco, catálogo cidade/UF, cálculo de pagamento, retenção de idempotência e métricas são decisões de backend ainda pendentes (**Suposições** deste contrato).

O frontend legado usa nomes como `name`, `vehicle`, `photo`, `service`, `category`, `referente` e `servico`. Um adaptador de leitura pode manter essa compatibilidade; ele não altera o contrato oficial deste arquivo nem os enums obrigatórios.

## 11. Fluxos executáveis

### 11.1 Criar prestador

```bash
curl -X POST 'https://api.motorworking.com.br/v1/prestadores' \
  -H 'Authorization: Bearer demo.jwt.token' -H 'Content-Type: application/json' \
  -d '{
    "nome":"Casa Verde Saúde",
    "contato_email":"contato@casaverde.example",
    "contato_whatsapp":"+5511999998888",
    "categoria":"SAUDE",
    "plano":"FREE",
    "taxa_comissao_percentual":10,
    "descricao":"Atendimento local"
  }'
```

Resposta `201` (campos gerados abreviados apenas no exemplo):

```json
{"id":"9b8d4e2a-5b57-4d1c-9c61-1f14cbcc2f0f","nome":"Casa Verde Saúde","categoria":"SAUDE","plano":"FREE","taxa_comissao_percentual":10,"ativo":true,"createdAt":"2026-12-02T22:00:00Z","updatedAt":"2026-12-02T22:00:00Z"}
```

### 11.2 Criar motorista com padrinho obrigatório

```bash
curl -X POST 'https://api.motorworking.com.br/v1/motoristas' \
  -H 'Authorization: Bearer demo.jwt.token' -H 'Content-Type: application/json' \
  -d '{
    "nome":"João da Silva",
    "contato_whatsapp":"+5511991112233",
    "veiculo_marca":"Toyota",
    "veiculo_modelo":"Corolla",
    "cidade":"São Paulo",
    "estado":"SP",
    "padrinho_id":"9b8d4e2a-5b57-4d1c-9c61-1f14cbcc2f0f"
  }'
```

Resposta `201` inclui `status:"ATIVO"`, `qr1_url` e `qr2_url`.

### 11.3 Capturar passageiro pelo QR1

```bash
curl -X POST 'https://api.motorworking.com.br/v1/passageiros' \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: 5f6c3c44-8d26-4a4d-bb2e-3f8b0dbb8c17' \
  -d '{
    "nome":"Maria Oliveira",
    "whatsapp":"+5511987654321",
    "origem":"QR_MOTORISTA",
    "motorista_id":"0a0f8d4e-8f1b-4fa9-a1a4-4ad3bd0fdd02",
    "padrinho_id":"9b8d4e2a-5b57-4d1c-9c61-1f14cbcc2f0f"
  }'
```

Resposta `201` contém `convertido:false`, timestamps e cria a indicação correspondente.

### 11.4 Listar vitrine

```bash
curl 'https://api.motorworking.com.br/v1/servicos?padrinho_id=9b8d4e2a-5b57-4d1c-9c61-1f14cbcc2f0f&disponivel=true&page=1&pageSize=20'
```

### 11.5 Confirmar conversão

```bash
curl -X POST 'https://api.motorworking.com.br/v1/indicacoes/a6e2f6de-0db3-4a1e-ae5d-8750f3ee98ca/conversao' \
  -H 'Authorization: Bearer demo.jwt.token' -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: 2d32e8f1-9a9d-43f8-a2c2-5ac3a33ab111' \
  -d '{"valor_venda_centavos":35000,"nota":"Primeiro atendimento confirmado"}'
```

Com taxa de 10%, o backend persiste `comissao_valor:3500`, marca a indicação como convertida e não cria uma segunda comissão em repetição idempotente.
