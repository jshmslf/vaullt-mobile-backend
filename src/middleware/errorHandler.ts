import { Request, Response, NextFunction } from 'express'

export function errorHandler(
    err: Error,
    req: Request,
    res: Response,
    next: NextFunction
) { 
    console.error(err.stack);

    const isDev = process.env.NODE_ENV !== 'production';

    res.status(500).json({ error: isDev ? err.message : 'Internal server error'})
}