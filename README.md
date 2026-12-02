# Blackline Estética Automotiva

Landing page em português para uma marca fictícia de Ribeirão Preto, desenvolvida como demonstração comercial da Cypher Sistemas. Todas as fotografias são ilustrativas e foram geradas por inteligência artificial.

A experiência inclui um hero fotográfico controlado por rolagem, comparador de pintura, galeria com ampliação e navegação por teclado, FAQ e uma simulação de orçamento. O formulário cria uma prévia no navegador e oferece a opção de copiá-la. Os dados são descartados ao fechar o modal.

## Tecnologias

HTML5, CSS e JavaScript em módulos ES, com Vite, GSAP, ScrollTrigger e Lenis. Os ícones são da Lucide Static. Barlow Condensed e Manrope são servidas localmente. O Sharp gera as versões WebP durante o desenvolvimento.

## Desenvolvimento

Use Node.js 22.12 ou superior.

```bash
npm ci
npm run dev
```

Use `npm.cmd` no PowerShell se a política local bloquear `npm.ps1`.

Use o endereço exibido por `npm run dev` para acompanhar alterações nos arquivos-fonte. Para uma prévia sem servidor, execute `npm run build` e abra `index.html` ou `dist/index.html`. O arquivo da raiz abre a última build gerada.

## Imagens

```bash
npm run optimize:images
```

O script procura PNGs recursivamente em `public/images` e grava os WebPs ao lado dos originais, com as proporções preservadas e sem ampliação. As duas imagens do comparador têm as mesmas dimensões finais. Os PNGs permanecem no repositório e a build publica as versões otimizadas.

## Build e publicação

```bash
npm run build
npm run preview
```

Publique o conteúdo de `dist/` em uma hospedagem estática HTTPS. A base relativa permite servir a página da raiz ou de uma subpasta. Quando houver uma URL pública, preencha `og:image` em `index.html` com o endereço HTTPS absoluto da imagem para os serviços que exigem esse formato. O metadado `noindex, follow` identifica a página como demonstração para os mecanismos de busca.
