# motorWorking

MVP do motorWorking: uma vitrine comunitária para encontrar motoristas, serviços e produtos locais — com contato direto pelo WhatsApp e QR Code individual.

## Demo

A demo está publicada em **https://olaconecta.github.io/motorworking/**.

- A aba **Motoristas** lista os perfis de demonstração.
- Os filtros segmentam por Táxi, Delivery, Mutirão e Serviços.
- **Convide passageiros** abre um QR Code com link único do motorista.
- **Quero entrar** salva novos cadastros no `localStorage` do navegador e gera o QR Code imediatamente.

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
