/* ============================================
   BLOCKCHAIN COMPLETE - AVEC VERIFICATION DU SOLDE
   ============================================

   Ce code implemente une blockchain complete avec :
   - Blocs et chaine de blocs (Challenge 1)
   - Proof of Work / Minage (Challenge 2)
   - Transactions et recompenses (Challenge 3)
   - Signatures cryptographiques (Challenge 4)
   - Verification du solde (securite)
   - Reseau P2P (WebSockets)
   - Smart contracts
   - Merkle Root (integrite des transactions)
   - Wallet (portefeuille numerique)

   Auteur : Yassine MAOUI
   Date : Avril 2026
   ============================================ */

// ============================================
// IMPORTATIONS DES MODULES
// ============================================

const SHA256 = require('crypto-js/sha256');
// Explication : SHA256 est une fonction de hashage qui transforme n'importe quelle donnee
// en une empreinte unique de 64 caracteres hexadecimaux.

const EC = require('elliptic').ec;
const ec = new EC('secp256k1');
// Explication : Elliptic permet de creer des paires de cles (publique/privée)
// secp256k1 est la meme courbe elliptique utilisee par Bitcoin.

const WebSocket = require('ws');
// Explication : WebSocket permet la communication en temps reel entre ordinateurs
// pour le reseau P2P (Peer-to-Peer).

// ============================================
// CLASSE SMART CONTRACT
// ============================================

class SmartContract {
    constructor(address, code, conditions) {
        this.address = address;      // Adresse unique du contrat sur la blockchain
        this.code = code;            // Fonction a executer quand les conditions sont remplies
        this.conditions = conditions; // Liste des conditions a verifier
        this.state = {};             // Etat interne du contrat (stocke des donnees)
        this.owner = null;           // Proprietaire du contrat
    }
    // Explication : Un smart contract est un programme automatique.
    // Il s'execute uniquement si TOUTES les conditions sont remplies.

    execute(transaction, blockchain) {
        // Verifie d'abord toutes les conditions
        if (!this.checkConditions(transaction)) {
            throw new Error("Conditions non remplies pour executer ce contrat");
        }
        // Execute le code du contrat
        const result = this.code(transaction, this.state, blockchain);
        this.state.lastExecution = Date.now();
        return result;
    }

    checkConditions(transaction) {
        for (const condition of this.conditions) {
            if (!condition(transaction)) return false;
        }
        return true;
    }
}

// ============================================
// CLASSE P2P NODE (RESEAU PAIR-A-PAIR)
// ============================================

class P2PNode {
    constructor(port, blockchain) {
        this.port = port;               // Port d'ecoute (ex: 5001, 5002...)
        this.blockchain = blockchain;   // Reference vers la blockchain partagee
        this.sockets = [];              // Liste des connexions actives
    }
    // Explication : Un noeud P2P represente un ordinateur dans le reseau.
    // Chaque noeud a une copie de la blockchain.

    start() {
        this.server = new WebSocket.Server({ port: this.port });
        this.server.on('connection', (socket) => {
            this.handleConnection(socket);
        });
        console.log(`Node P2P demarre sur le port ${this.port}`);
    }

    handleConnection(socket) {
        this.sockets.push(socket);
        socket.on('message', (message) => {
            this.handleMessage(socket, JSON.parse(message));
        });
        socket.send(JSON.stringify({
            type: 'CHAIN',
            data: this.blockchain.chain
        }));
    }

    handleMessage(socket, message) {
        switch(message.type) {
            case 'NEW_BLOCK':
                this.blockchain.addBlock(message.data);
                this.broadcast(message);
                break;
            case 'NEW_TRANSACTION':
                this.blockchain.addTransaction(message.data);
                this.broadcast(message);
                break;
            case 'REQUEST_CHAIN':
                socket.send(JSON.stringify({
                    type: 'CHAIN',
                    data: this.blockchain.chain
                }));
                break;
            case 'CHAIN':
                this.blockchain.replaceChain(message.data);
                break;
        }
    }

    broadcast(message) {
        for (const socket of this.sockets) {
            socket.send(JSON.stringify(message));
        }
    }

    connectTo(host, port) {
        const socket = new WebSocket(`ws://${host}:${port}`);
        socket.on('open', () => {
            console.log(`Connecte a ${host}:${port}`);
            this.sockets.push(socket);
            socket.send(JSON.stringify({ type: 'REQUEST_CHAIN', data: {} }));
        });
        socket.on('message', (message) => {
            this.handleMessage(socket, JSON.parse(message));
        });
    }
}

// ============================================
// CLASSE TRANSACTION
// ============================================

class Transaction {
    constructor(fromAddress, toAddress, amount, contractAddress = null) {
        this.fromAddress = fromAddress;     // Adresse de l'expediteur (clé publique)
        this.toAddress = toAddress;         // Adresse du destinataire (clé publique)
        this.amount = amount;               // Montant transfere
        this.timestamp = Date.now();        // Date et heure de la transaction
        this.signature = null;              // Signature (remplie par signTransaction)
        this.contractAddress = contractAddress; // Adresse du smart contract (optionnel)
    }
    // Explication : Une transaction represente un transfert d'argent.
    // fromAddress = null signifie que c'est une recompense de minage.

    calculateHash() {
        return SHA256(
            this.fromAddress +
            this.toAddress +
            this.amount +
            this.timestamp +
            (this.contractAddress || '')
        ).toString();
    }
    // Explication : Calcule l'empreinte unique de la transaction.

    signTransaction(signingKey) {
        if (signingKey.getPublic('hex') !== this.fromAddress) {
            throw new Error("Vous ne pouvez pas signer pour un autre portefeuille");
        }
        const hashTx = this.calculateHash();
        const sig = signingKey.sign(hashTx, 'base64');
        this.signature = sig.toDER('hex');
    }
    // Explication : Signe la transaction avec la CLÉ PRIVEE.
    // Prouve que c'est bien le proprietaire qui autorise le transfert.

    isValid() {
        if (this.fromAddress === null) return true;
        if (!this.signature) throw new Error("Pas de signature");
        const publicKey = ec.keyFromPublic(this.fromAddress, 'hex');
        return publicKey.verify(this.calculateHash(), this.signature);
    }
    // Explication : Verifie la signature avec la CLÉ PUBLIQUE.
    // Tout le monde peut verifier sans connaître la cle privee.
}

// ============================================
// MERKLE TREE
// ============================================

function calculateMerkleRoot(transactions) {
    if (transactions.length === 0) return SHA256('').toString();

    // Prend les hashs de toutes les transactions
    let layer = transactions.map(tx => SHA256(JSON.stringify(tx)).toString());

    // Remonte l'arbre en combinant les paires jusqu'a obtenir la racine
    while (layer.length > 1) {
        const nextLayer = [];
        for (let i = 0; i < layer.length; i += 2) {
            const left = layer[i];
            const right = i + 1 < layer.length ? layer[i + 1] : left; // duplique si nombre impair
            nextLayer.push(SHA256(left + right).toString());
        }
        layer = nextLayer;
    }

    return layer[0];
}
// Explication : Le Merkle Root est un hash unique qui represente toutes les transactions du bloc.
// Si une seule transaction est modifiee, le Merkle Root change completement.
// C'est une structure en forme d'arbre binaire de hashs.

// ============================================
// CLASSE WALLET (PORTEFEUILLE)
// ============================================

class Wallet {
    constructor() {
        this.keyPair = ec.genKeyPair();
        this.publicKey = this.keyPair.getPublic('hex');
        this.privateKey = this.keyPair.getPrivate('hex');
    }
    // Explication : Un portefeuille = une paire de cles (publique + privee).
    // La cle publique est l'adresse visible par tous.
    // La cle privee permet de signer les transactions (garder en secret !).

    getBalance(blockchain) {
        return blockchain.getBalanceOfAddress(this.publicKey);
    }

    createTransaction(toAddress, amount, blockchain) {
        const balance = this.getBalance(blockchain);
        if (balance < amount) {
            throw new Error(`Solde insuffisant: ${balance} coins disponibles`);
        }
        const tx = new Transaction(this.publicKey, toAddress, amount);
        tx.signTransaction(this.keyPair);
        return tx;
    }

    // Restaurer un portefeuille a partir d'une cle privee existante
    static fromPrivateKey(privateKeyHex) {
        const wallet = new Wallet();
        wallet.keyPair = ec.keyFromPrivate(privateKeyHex, 'hex');
        wallet.publicKey = wallet.keyPair.getPublic('hex');
        wallet.privateKey = privateKeyHex;
        return wallet;
    }
}

// ============================================
// CLASSE BLOCK
// ============================================

class Block {
    constructor(timestamp, transactions, previousHash = '') {
        this.timestamp = timestamp;           // Date de creation du bloc
        this.transactions = transactions;     // Liste des transactions du bloc
        this.previousHash = previousHash;     // Hash du bloc precedent (crée le lien)
        this.merkleRoot = calculateMerkleRoot(transactions); // Racine de l'arbre de Merkle
        this.nonce = 0;                       // Nombre utilise pour le minage
        this.hash = this.calculateHash();     // Hash de ce bloc
    }
    // Explication : Un bloc est un conteneur de transactions.
    // previousHash est ce qui crée la "chaine" : chaque bloc pointe vers le precedent.
    // merkleRoot garantit l'integrite de toutes les transactions du bloc.

    calculateHash() {
        return SHA256(
            this.previousHash +
            this.timestamp +
            this.merkleRoot +
            this.nonce
        ).toString();
    }
    // Explication : Le hash depend du merkleRoot (qui contient toutes les transactions) + du nonce.

    mineBlock(difficulty) {
        const target = Array(difficulty + 1).join("0");
        while (this.hash.substring(0, difficulty) !== target) {
            this.nonce++;
            this.hash = this.calculateHash();
        }
        console.log(`Bloc mine: ${this.hash} (nonce: ${this.nonce})`);
    }
    // Explication : PROOF OF WORK - cherche un hash qui commence par "000".
    // Plus la difficulte est haute, plus il faut d'essais.

    hasValidTransactions() {
        for (const tx of this.transactions) {
            if (!tx.isValid()) return false;
        }
        return true;
    }
    // Explication : Verifie que TOUTES les transactions du bloc sont valides.
}

// ============================================
// CLASSE BLOCKCHAIN
// ============================================

class Blockchain {
    constructor() {
        this.chain = [this.createGenesisBlock()];
        this.difficulty = 3;
        this.pendingTransactions = [];
        this.miningReward = 50;
        this.smartContracts = new Map();
        this.p2pNode = null;
    }
    // Explication : La blockchain est une liste de blocs relies entre eux.
    // pendingTransactions est la file d'attente avant minage.

    createGenesisBlock() {
        return new Block(Date.now(), [], "0");
    }
    // Explication : Crée le PREMIER bloc (bloc 0).
    // Il a previousHash = "0" car il n'y a pas de bloc avant lui.

    getLatestBlock() {
        return this.chain[this.chain.length - 1];
    }

    deploySmartContract(code, conditions, owner) {
        const contractAddress = SHA256(owner + Date.now()).toString();
        const contract = new SmartContract(contractAddress, code, conditions);
        contract.owner = owner;
        this.smartContracts.set(contractAddress, contract);
        console.log(`Smart contract deploye: ${contractAddress.substring(0, 30)}...`);
        return contractAddress;
    }

    executeSmartContract(contractAddress, transaction) {
        const contract = this.smartContracts.get(contractAddress);
        if (!contract) throw new Error("Smart contract non trouve");
        if (contract.owner && transaction.fromAddress !== contract.owner) {
            throw new Error("Seul le proprietaire peut executer ce contrat");
        }
        return contract.execute(transaction, this);
    }

    addTransaction(transaction) {
        // Verification 1 : adresses valides
        if (!transaction.fromAddress || !transaction.toAddress) {
            throw new Error("Transaction must include from and to address");
        }
        
        // Verification 2 : signature valide
        if (!transaction.isValid()) {
            throw new Error("Cannot add invalid transaction");
        }
        
        // Verification 3 : solde suffisant (NOUVEAU - securite)
        if (transaction.fromAddress !== null) {
            const balance = this.getBalanceOfAddress(transaction.fromAddress);
            if (balance < transaction.amount) {
                throw new Error(
                    `Solde insuffisant: ${balance} coins mais veut envoyer ${transaction.amount} coins`
                );
            }
        }
        
        this.pendingTransactions.push(transaction);
        
        if (this.p2pNode) {
            this.p2pNode.broadcast({
                type: 'NEW_TRANSACTION',
                data: transaction
            });
        }
    }
    // Explication : Verifie que l'expediteur a assez d'argent avant d'accepter.

    minePendingTransactions(miningRewardAddress) {
        for (const tx of this.pendingTransactions) {
            if (tx.contractAddress) {
                try {
                    this.executeSmartContract(tx.contractAddress, tx);
                } catch (error) {
                    console.log(`Transaction ignoree: ${error.message}`);
                }
            }
        }

        const rewardTx = new Transaction(null, miningRewardAddress, this.miningReward);
        this.pendingTransactions.push(rewardTx);

        const block = new Block(Date.now(), this.pendingTransactions, this.getLatestBlock().hash);
        block.mineBlock(this.difficulty);

        this.chain.push(block);
        this.pendingTransactions = [];
        
        if (this.p2pNode) {
            this.p2pNode.broadcast({
                type: 'NEW_BLOCK',
                data: block
            });
        }
        
        return block;
    }
    // Explication : Mine toutes les transactions en attente.
    // Le mineur recoit une recompense de 100 coins.

    addBlock(newBlock) {
        if (!newBlock.hasValidTransactions()) {
            throw new Error("Block contains invalid transactions");
        }
        newBlock.previousHash = this.getLatestBlock().hash;
        newBlock.hash = newBlock.calculateHash();
        this.chain.push(newBlock);
    }

    replaceChain(newChain) {
        if (newChain.length <= this.chain.length) return;
        if (!this.isChainValid(newChain)) return;
        console.log("Mise a jour de la blockchain");
        this.chain = newChain;
    }

    getBalanceOfAddress(address) {
        let balance = 0;
        for (const block of this.chain) {
            for (const trans of block.transactions) {
                if (trans.fromAddress === address) balance -= trans.amount;
                if (trans.toAddress === address) balance += trans.amount;
            }
        }
        return balance;
    }
    // Explication : Calcule le solde = total recu - total envoye.
    // Parcourt TOUS les blocs et TOUTES les transactions.

    isChainValid(chain = null) {
        const chainToCheck = chain || this.chain;
        for (let i = 1; i < chainToCheck.length; i++) {
            const currentBlock = chainToCheck[i];
            const previousBlock = chainToCheck[i - 1];

            if (!currentBlock.hasValidTransactions()) return false;
            if (currentBlock.hash !== currentBlock.calculateHash()) return false;
            if (currentBlock.previousHash !== previousBlock.hash) return false;
        }
        return true;
    }
    // Explication : Verifie l'integrite de toute la blockchain.
    // 1. Signatures valides ? 2. Hashs corrects ? 3. Liens bons ?

    initP2P(port) {
        this.p2pNode = new P2PNode(port, this);
        this.p2pNode.start();
        return this.p2pNode;
    }
}

// ============================================
// TEST
// ============================================

console.log("\n=== TEST BLOCKCHAIN AVEC MERKLE ROOT ET WALLET ===\n");

// Creation des portefeuilles via la classe Wallet
const yassineWallet = new Wallet();
const friendWallet = new Wallet();

console.log("Portefeuille Yassine cree: " + yassineWallet.publicKey.substring(0, 30) + "...");
console.log("Portefeuille Friend cree:  " + friendWallet.publicKey.substring(0, 30) + "...\n");

const myCoin = new Blockchain();

// Premier minage pour avoir des coins
console.log("1. Premier minage (Yassine mine)");
myCoin.minePendingTransactions(yassineWallet.publicKey);
console.log("   Merkle Root du bloc: " + myCoin.chain[1].merkleRoot.substring(0, 30) + "...");
console.log("   Solde Yassine: " + yassineWallet.getBalance(myCoin) + " coins\n");

// Transaction via le Wallet
console.log("2. Transaction: Yassine -> Friend (30 coins) via Wallet");
const tx1 = yassineWallet.createTransaction(friendWallet.publicKey, 30, myCoin);
myCoin.addTransaction(tx1);

// Minage de la transaction
console.log("3. Minage de la transaction");
myCoin.minePendingTransactions(yassineWallet.publicKey);
console.log("   Merkle Root du bloc: " + myCoin.chain[2].merkleRoot.substring(0, 30) + "...");

// Verification des soldes
console.log("\n4. Soldes finaux:");
console.log("   Solde Yassine: " + yassineWallet.getBalance(myCoin) + " coins");
console.log("   Solde Friend:  " + friendWallet.getBalance(myCoin) + " coins");
console.log("   Blockchain valide: " + myCoin.isChainValid());

// Test verification du solde insuffisant
console.log("\n5. Test solde insuffisant (envoi 500 coins)");
try {
    const tx2 = yassineWallet.createTransaction(friendWallet.publicKey, 500, myCoin);
    myCoin.addTransaction(tx2);
    console.log("   ERREUR: La transaction aurait du etre rejetee");
} catch (error) {
    console.log("   Transaction REJETEE: " + error.message);
}

console.log("\n=== FIN DU TEST ===");
console.log("Nombre de blocs: " + myCoin.chain.length);

// ============================================
// EXPORTS (pour le serveur web)
// ============================================

module.exports = { Blockchain, Block, Transaction, Wallet, calculateMerkleRoot };