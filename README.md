# EventPass — DApp de eventos e bilheteria

DApp de bilheteria digital com contratos Solidity, Hardhat e interface HTML/CSS/JavaScript sem etapa de build. Cada evento é um contrato `EventTicket` criado pela `EventFactory`.

## Requisitos

- Node.js 18 ou superior e npm
- MetaMask para interagir com a interface
- Uma URL RPC Sepolia e uma carteira de teste com ETH Sepolia para publicar contratos

## Instalação e testes locais

```powershell
npm install
npx hardhat compile
npx hardhat test
```

Os testes executam na rede local efêmera do Hardhat; não precisam de carteira ou ETH de teste.

## Deploy na Sepolia

1. Copie `.env.example` para `.env`.
2. Preencha `SEPOLIA_RPC_URL` com a URL RPC do seu provedor e `PRIVATE_KEY` com uma chave de carteira de teste. Nunca compartilhe ou versione o arquivo `.env`; não use uma carteira com fundos reais.
3. Faça o deploy:

   ```powershell
   npx hardhat run scripts/deploy.js --network sepolia
   ```

4. Copie o endereço `EventFactory deployed at` exibido no terminal.
5. Abra `frontend/app.js` e substitua `REPLACE_WITH_DEPLOYED_FACTORY_ADDRESS` pelo endereço da Factory.
6. Importe a carteira no MetaMask, selecione a rede Sepolia e acesse a interface servida por HTTP.

O deploy imprime também a ABI completa da Factory para referência. A interface já contém apenas as assinaturas necessárias para as chamadas da Factory e dos eventos filhos; não precisa colar a ABI completa.

## Executar o frontend

Na raiz do projeto, em outro terminal:

```powershell
npx http-server ./frontend
```

Ou, se Python estiver instalado:

```powershell
python -m http.server 8000 --directory frontend
```

Abra a URL indicada pelo servidor. O frontend usa `ethers.js` v6 por CDN e não deve ser aberto via `file://`.

## Publicação para apresentação

O frontend estático é publicado no GitHub Pages pelo workflow `Deploy frontend to GitHub Pages` sempre que há alterações em `frontend/` na branch `main`. Após a conclusão do workflow, acesse:

https://athilarchanji.github.io/eventpass-web3-ticketing/

Na primeira publicação, habilite o Pages em **Settings → Pages → Build and deployment → Source → GitHub Actions**. Depois, inicie o workflow em **Actions → Deploy frontend to GitHub Pages → Run workflow**. As próximas alterações em `frontend/` na branch `main` serão publicadas automaticamente.

## Utilização

- **Criar evento:** conecte a carteira organizadora e preencha nome, preço em ETH, capacidade e limite por carteira.
- **Comprar ingresso:** conecte uma carteira participante e use o botão no cartão do evento. O pagamento deve corresponder exatamente ao preço.
- **Portaria:** cada cartão exibe o endereço do contrato filho; use **Copiar endereço** ou **Usar na portaria** para preencher o campo. Informe também o endereço do participante para fazer check-in ou pausar/retomar vendas. Essas operações de administração são autorizadas somente ao organizador do evento.
- **Feed:** eventos de criação são observados na Factory; compras e validações são observadas nos contratos filhos. O cartão atualiza a disponibilidade quando há novas transações.

Os saldos enviados para os contratos de evento não têm função de saque implementada neste escopo acadêmico; não envie fundos além do preço do ingresso.
