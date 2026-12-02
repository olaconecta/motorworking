# motorWorking

MVP do motorWorking: uma vitrine comunitária para encontrar motoristas, serviços e produtos locais — com contato direto pelo WhatsApp e QR Code individual.

## Demo

A demo está publicada em **https://olaconecta.github.io/motorworking/**.

- A aba **Motoristas** lista os perfis de demonstração.
- Os filtros segmentam por Táxi, Delivery, Mutirão e Serviços.
- **Gerar os 2 QR codes** abre os dois links distintos: QR 1 para cadastro de passageiro e QR 2 para a vitrine pública do motorista.
- A página **Cadastro de passageiro** recebe `referente` e `servico` pela URL, pré-preenche o serviço indicado e registra a atribuição ao motorista no `localStorage`.
- A página **Vitrine pública** (`/motorista/?slug=...`) lista o menu de produtos/serviços sem login.

> Este primeiro MVP não tem backend: os dados criados pelo usuário ficam apenas no navegador em que foram cadastrados. Os seis perfis iniciais são mock data para a demo.

## Rodar localmente

Como é uma página estática, qualquer servidor HTTP serve:

```bash
python3 -m http.server 4173
# abra http://localhost:4173
```

Não há dependências para instalar. O QR Code usa [qrcode.js](https://github.com/davidshimjs/qrcodejs) via CDN.

## Deploy

O deploy acontece automaticamente no GitHub Pages (source: branch `main`, raiz `/`) sempre que há push. A URL pública é `https://olaconecta.github.io/motorworking/`.

Para publicar uma cópia própria:

```bash
gh repo create Olaconecta/motorworking --public --source=. --push
gh api -X POST repos/Olaconecta/motorworking/pages --input - <<'JSON'
{"source":{"branch":"main","path":"/"}}
JSON
```

## Próximo passo recomendado

Trocar `localStorage` por uma tabela Supabase/Firebase, mantendo o mesmo formato de `driver`, para que cada cadastro seja visível para todos os passageiros.
