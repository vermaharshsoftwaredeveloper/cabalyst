import express from "express";
import authMiddleware from "../../../middlewares/auth.middleware.js";
import { requireActiveAccount } from "../../../middlewares/permission.middleware.js";
import {
    resolveMerchantContext,
    requireMerchantWebAccess,
} from "../../../middlewares/merchant.middleware.js";

import {
    getAllCountryDirectories,
    getCountryDirectoryDetails,
    getCountryDirectoryDropdown,
} from "../../../controller/admin/countryDirectory/countryDirectory.controller.js";

import {
    getAllStateDirectories,
    getStateDirectoryDetails,
} from "../../../controller/admin/stateDirectory/stateDirectory.controller.js";

import {
    getAllCityDirectories,
    getCityDirectoryDetails,
    getCityDirectoryDropdown,
} from "../../../controller/admin/cityDirectory/cityDirectory.controller.js";

import {
    getAllAirportDirectories,
} from "../../../controller/admin/airportDirectory/airportDirectory.controller.js";

const commonMiddleware = [
    authMiddleware,
    requireActiveAccount(),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess(),
];

// Country Router
const countryRouter = express.Router();
countryRouter.use(...commonMiddleware);
countryRouter.get("/get-all", getAllCountryDirectories);
countryRouter.get("/dropdown", getCountryDirectoryDropdown);
countryRouter.get("/details", getCountryDirectoryDetails);

// State Router
const stateRouter = express.Router();
stateRouter.use(...commonMiddleware);
stateRouter.get("/get-all", getAllStateDirectories);
stateRouter.get("/details", getStateDirectoryDetails);

// City Router
const cityRouter = express.Router();
cityRouter.use(...commonMiddleware);
cityRouter.get("/get-all", getAllCityDirectories);
cityRouter.get("/dropdown", getCityDirectoryDropdown);
cityRouter.get("/details", getCityDirectoryDetails);

// Airport Router
const airportRouter = express.Router();
// Removed authentication to make this public
airportRouter.get("/get-all", getAllAirportDirectories);

export {
    countryRouter as merchantCountryDirectoryRouter,
    stateRouter as merchantStateDirectoryRouter,
    cityRouter as merchantCityDirectoryRouter,
    airportRouter as merchantAirportDirectoryRouter,
};
