# Instalação do Zoom Tech PDV como aplicativo (PWA)

Esta versão adiciona o manifesto e o Service Worker do **PDV principal**. O manifesto `diagnostic.webmanifest` continua separado e pertence somente ao diagnóstico de hardware.

## Publicação
- Publique a pasta raiz deste projeto (a pasta que contém `index.html`) no mesmo domínio HTTPS em que o PDV já funciona.
- Confirme que estes endereços abrem sem erro: `/manifest.webmanifest`, `/service-worker.js`, `/icon-192.png` e `/icon-512.png`.
- Se usar Cloudflare Pages, o diretório de saída deve ser a raiz do projeto, onde está o `index.html`.
- Depois de publicar, faça uma atualização forçada/limpe os dados do site no Chrome caso ele tenha guardado a configuração antiga.

## Instalação no Android
1. Abra o domínio do PDV no Chrome atualizado.
2. Entre no menu ⋮ e procure **Instalar app** (não escolha “Criar atalho”).
3. Confirme a instalação. O Zoom Tech PDV deverá aparecer na lista de aplicativos e abrir em janela independente, sem a barra de endereço do Chrome.

## Observações
- O site precisa estar em HTTPS.
- O manifesto usa `display: standalone` e ícones próprios da Zoom Tech.
- O Service Worker mantém arquivos estáticos em cache para melhorar a abertura e oferece uma tela de contingência offline. Login, chamadas REST, armazenamento e funções do Supabase não são armazenados em cache; o PDV continua precisando de conexão para acessar dados.
- Se a opção de instalar continuar indisponível, verifique no Chrome DevTools > Application > Manifest e Service Workers se há erros de carregamento. Confirme também que o domínio publicado está servindo estes arquivos da raiz, sem redirecionamentos ou 404.
