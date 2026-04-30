/* ============================================
   SERVEUR API REST - BLOCKCHAIN FRONTEND
   ============================================
   Expose la blockchain via une API HTTP
   pour l'interface web.
   ============================================ */

const express = require('express');
const path = require('path');
const { Blockchain, Transaction, Wallet } = require('./blockchain');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Instance partagee de la blockchain
const myCoin = new Blockchain();

// Wallets en memoire (adresse publique -> wallet)
const wallets = {};

// ============================================
// ROUTES API
// ============================================

// GET /api/chain - Retourne toute la blockchain
app.get('/api/chain', (req, res) => {
    res.json({
        chain: myCoin.chain.map(block => ({
            timestamp: block.timestamp,
            previousHash: block.previousHash,
            hash: block.hash,
            merkleRoot: block.merkleRoot,
            nonce: block.nonce,
            transactions: block.transactions
        })),
        length: myCoin.chain.length,
        isValid: myCoin.isChainValid()
    });
});

// POST /api/wallet - Cree un nouveau portefeuille
app.post('/api/wallet', (req, res) => {
    const wallet = new Wallet();
    wallets[wallet.publicKey] = wallet;
    res.json({
        publicKey: wallet.publicKey,
        privateKey: wallet.privateKey,
        balance: 0
    });
});

// GET /api/balance/:address - Solde d'une adresse
app.get('/api/balance/:address', (req, res) => {
    const balance = myCoin.getBalanceOfAddress(req.params.address);
    res.json({ address: req.params.address, balance });
});

// GET /api/pending - Transactions en attente
app.get('/api/pending', (req, res) => {
    res.json({ pending: myCoin.pendingTransactions });
});

// POST /api/transaction - Cree une transaction
app.post('/api/transaction', (req, res) => {
    const { fromAddress, toAddress, amount, privateKey } = req.body;

    if (!fromAddress || !toAddress || !amount || !privateKey) {
        return res.status(400).json({ error: 'Champs manquants: fromAddress, toAddress, amount, privateKey' });
    }

    try {
        const wallet = Wallet.fromPrivateKey(privateKey);
        if (wallet.publicKey !== fromAddress) {
            return res.status(403).json({ error: 'Cle privee incorrecte pour cette adresse' });
        }
        const tx = wallet.createTransaction(toAddress, Number(amount), myCoin);
        myCoin.addTransaction(tx);
        res.json({ message: 'Transaction ajoutee aux transactions en attente', transaction: tx });
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
});

// POST /api/mine - Mine les transactions en attente
app.post('/api/mine', (req, res) => {
    const { minerAddress } = req.body;
    if (!minerAddress) {
        return res.status(400).json({ error: 'minerAddress requis' });
    }
    const block = myCoin.minePendingTransactions(minerAddress);
    res.json({
        message: 'Bloc mine avec succes !',
        block: {
            hash: block.hash,
            merkleRoot: block.merkleRoot,
            nonce: block.nonce,
            transactions: block.transactions.length
        },
        newBalance: myCoin.getBalanceOfAddress(minerAddress)
    });
});

// ============================================
// DEMARRAGE
// ============================================

const PORT = 3000;
app.listen(PORT, () => {
    console.log(`\n=== SERVEUR BLOCKCHAIN DEMARRE ===`);
    console.log(`Interface web : http://localhost:${PORT}`);
    console.log(`API REST      : http://localhost:${PORT}/api/chain`);
    console.log(`==========================================\n`);
});
