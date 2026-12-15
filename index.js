///      ॐ 卐 ॐ      ॐ 卐 ॐ      ॐ 卐 ॐ      श्री गणेश      ॐ 卐 ॐ      ॐ 卐 ॐ      ॐ 卐 ॐ      ///

import 'dotenv/config';
import { createServer } from 'http';
import app from './app.js';
import { startBookingRequestWorker } from './src/api/v1/services/bookingRequestWorker.service.js';
import { startBannerScheduler } from './src/api/v1/services/bannerScheduler.service.js';
import { startNightlyOverageBillingScheduler } from './src/api/v1/services/nightlyOverageBilling.service.js';
import { initializeSocketServer } from './src/api/v1/socket/socket.server.js';


const server = createServer(app)
initializeSocketServer(server)
const port = parseInt(process.env.PORT || process.env.APPID || 8000)


try {
    server.listen(port, (err) => {
        if (err) {
            console.log(err);
        }
        console.log(`Backend running on port ${port}`);
        startBookingRequestWorker();
        startBannerScheduler();
        startNightlyOverageBillingScheduler();
    })
} catch (error) {
    console.log(error)

}

///      ॐ 卐 ॐ      ॐ 卐 ॐ      ॐ 卐 ॐ      श्री गणेश      ॐ 卐 ॐ      ॐ 卐 ॐ      ॐ 卐 ॐ      ///
