import express from 'express'
import dotenv from 'dotenv'
import { errorHandler } from './middleware/errorHandler'
import usersRouter from './routes/users'
import cors from 'cors';
import vaultRouter from './routes/vault';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
}))

app.use(express.json())

app.use('/users', usersRouter);
app.use('/vault', vaultRouter);

app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use(errorHandler)

app.listen(PORT, () => {
    console.log(`Vault API running on port:${PORT}`)
})