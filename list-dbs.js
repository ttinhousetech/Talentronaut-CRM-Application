const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
    console.error('Set MONGODB_URI before running this script.');
    process.exit(1);
}

async function listDatabases() {
    try {
        await mongoose.connect(MONGODB_URI);
        const admin = mongoose.connection.db.admin();
        const dbs = await admin.listDatabases();
        console.log('\n--- Databases ---');
        dbs.databases.forEach(db => console.log(`- ${db.name}`));
        console.log('-----------------');

        console.log('\nCurrent Database Name:', mongoose.connection.db.databaseName);
    } catch (error) {
        console.error('Error:', error);
    } finally {
        await mongoose.disconnect();
    }
}

listDatabases();
