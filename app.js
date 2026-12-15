import express, { static as expressStatic, urlencoded, json } from 'express';
import path from 'path';
import cors from 'cors';
import compression from 'compression';
const app = express();
import morgan from 'morgan';
import version1APi from "./src/api/v1/index.js";
import version2Api from "./src/api/v2/index.js";
import prisma, { connectDB } from './src/api/v1/config/db.js';
import responseHelper from './src/api/v1/helper/response.helper.js';

import { corsOriginValidator } from './src/api/v1/helper/common/cors/dynamicCors.helper.js';

//----------use dependencies----------------------------------
app.use(morgan('dev'));

app.use(cors(
    {
        origin: corsOriginValidator,
        methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"],
        credentials: true,
    }
));

app.use('/static', expressStatic('static'))

app.get('/favicon.ico', (req, res) => res.redirect(301, '/static/logos/favicon.png'));

app.get('/test-webrtc', (req, res) => {
    res.sendFile(path.resolve('test_webrtc_call.html'));
});

app.use(urlencoded({ extended: false, limit: '25mb' }));
app.use(json({
    limit: '25mb',
    verify: (req, res, buf) => {
        req.rawBody = buf;
    }
}));

app.use(compression())

// initialise database connection as early as possible
connectDB().catch(err => {
    console.error('Failed to connect to DB in app startup', err);
});

app.get('/health', async (req, res) => {
    try {
        await prisma.$queryRawUnsafe('SELECT 1');

        return responseHelper.success(res, 'Health check passed.', {
            status: 'up',
            database: 'up',
            uptime: process.uptime(),
            timestamp: new Date().toISOString(),
        });
    } catch (error) {
        console.error('Health check failed:', error);

        return responseHelper.sendResponse(res, 503, false, 'Health check failed.', error.message, {
            status: 'down',
            database: 'down',
            uptime: process.uptime(),
            timestamp: new Date().toISOString(),
        });
    }
});



app.use("/v1", version1APi);
app.use("/v2", version2Api);


app.use(async (req, res) => {
    await responseHelper.badRequest(res, 'Invalid URI');
});

// Global application error handling middleware
app.use((err, req, res, next) => {
    console.error('Global error handler caught:', err);

    if (res.headersSent) {
        return next(err);
    }

    // Retain CORS headers on error responses so browser clients do not conceal errors as "Network Error"
    const origin = req.headers.origin;
    if (origin) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
    }

    if (err.type === 'entity.too.large' || err.status === 413 || err.statusCode === 413) {
        return responseHelper.sendResponse(
            res,
            413,
            false,
            'Request payload too large. The content exceeds the allowable limit.',
            'Content Too Large',
            null,
        );
    }

    if (err.name === 'MulterError') {
        if (err.code === 'LIMIT_FILE_SIZE') {
            return responseHelper.sendResponse(
                res,
                413,
                false,
                'File size exceeds the allowed limit. Please upload a smaller file.',
                'Content Too Large',
                null,
            );
        }
        return responseHelper.badRequest(res, `File upload error: ${err.message}`);
    }

    const statusCode = err.status || err.statusCode || 500;
    const message = err.message || 'Internal server error';

    return responseHelper.sendResponse(res, statusCode, false, message, err.name || 'Error', null);
});

export default app;
