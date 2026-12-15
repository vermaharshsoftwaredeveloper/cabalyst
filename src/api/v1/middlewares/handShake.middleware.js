
import responseHelper from '../helper/response.helper.js';


const handShakeMiddleware = (req, res, next) => {
    const handshakeKey = req.headers['x-api-key'];

    if (!handshakeKey) {
        return responseHelper.unauthorized(res, 'Please provide a valid handshake key in the headers.');
    }

    if (handshakeKey !== process.env.HANDSHAKE_KEY) {
        return responseHelper.unauthorized(res, 'The provided handshake key does not match.');
    }

    next();
};

export { handShakeMiddleware };
