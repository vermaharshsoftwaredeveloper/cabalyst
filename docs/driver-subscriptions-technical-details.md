# RideSwift Driver Subscription & Revenue Model - Technical Documentation

This document contains a comprehensive technical breakdown of the database updates, newly created files, modified files, and system API contracts implemented for the **Driver Subscription & Revenue Model** system.

---

# Part 1: Files Created & Modified (बदलाव और नई फ़ाइलें)

Niche di gayi har ek file (jo modify ki gayi hai ya nayi banayi gayi hai) ka detailed explanation 3 points me diya gaya hai:

---

## 1. `prisma/schema.prisma` (Modified - संशोधित)

### 1. Explanation
This file defines the database structure (Prisma models, fields, enums, and relations) for the RideSwift system.
*(यह फ़ाइल राइडस्विफ्ट सिस्टम के डेटाबेस स्ट्रक्चर, टेबल्स, फील्ड्स और उनके बीच के संबंधों को परिभाषित करती है।)*

### 2. Logic-Explanation in Simple Hindi
डेटाबेस में रेवेन्यू मॉडल्स को दो भागों (`SUBSCRIPTION` और `COMMISSION`) में बांटने के लिए हमने Enums और fields जोड़े हैं। मर्चेंट की प्रोफाइल में सब्सक्रिप्शन पर जीएसटी कॉन्फ़िगर करने के लिए एक फील्ड बनाया। ड्राइवर के सब्सक्रिप्शन प्राइसिंग और परचेज हिस्ट्री को मैनेज करने के लिए दो नए टेबल्स `DriverSubscriptionPlan` और `DriverSubscriptionPurchase` बनाए और उनके बीच 1-to-many रिलेशंस सेट किए।

### 3. Kya Change Kiya aur Kyu Change Kiya
* **Kya Change Kiya:**
  * `RevenueModel` Enum add kiya (`SUBSCRIPTION`, `COMMISSION`).
  * `SaaSPlan` model me `revenueModel` field add kiya.
  * `Merchant` model me `gstOnSubscription` (`Decimal?`) field add kiya.
  * `WalletReferenceType` enum me `DRIVER_SUBSCRIPTION` entry add ki.
  * Naye models `DriverSubscriptionPlan` aur `DriverSubscriptionPurchase` add kiye.
* **Kyu Change Kiya:**
  * **SaaS Billing Isolation:** सास प्लान में रेवेन्यू मॉडल जोड़ने से एडमिन यह तय कर सकता है कि कौन सा मर्चेंट किस बिलिंग स्ट्रक्चर पर चलेगा।
  * **Driver Pricing and Purchase Logs:** ड्राइवरों के लिए लोकेशन (शहर) और गाड़ी के आधार पर प्राइसिंग कॉन्फ़िगर करने और ड्राइवर वॉलेट पेमेंट्स का ऑडिट ट्रेल रखने के लिए नए टेबल्स और रिलेशंस जरूरी थे।

---

## 2. `src/api/v1/helper/admin/manageMerchants/manageMerchants.helper.js` (Modified - संशोधित)

### 1. Explanation
This file contains the helper logic for creating, updating, and formatting merchant profiles on the Admin side.
*(इस फ़ाइल में एडमिन पैनल से मर्चेंट प्रोफाइल बनाने, अपडेट करने और उसे फॉर्मेट करने की मुख्य लॉजिक है।)*

### 2. Logic-Explanation in Simple Hindi
जब एडमिन मर्चेंट को बनाता या अपडेट करता है, तो इनपुट डेटा में `gstOnSubscription` को रीड किया जाता है। डेटाबेस में मर्चेंट को सेव करने से पहले लॉजिक चेक करता है कि मर्चेंट का असाइन किया हुआ सास प्लान `SUBSCRIPTION` मॉडल का है या नहीं। अगर प्लान कमीशन मॉडल का है और एडमिन जीएसटी सेट करने की कोशिश करता है, तो सिस्टम एरर देकर बदलाव रोक देता है।

### 3. Kya Change Kiya aur Kyu Change Kiya
* **Kya Change Kiya:**
  * `normalizeMerchantPayload` में `gstOnSubscription` को फ़िल्टर करके नंबर में कन्वर्ट किया।
  * `createMerchantHelper` और `updateMerchantHelper` में चेक लगाया कि `gstOnSubscription` तभी सेव होगा जब सास प्लान का `revenueModel` 'SUBSCRIPTION' हो।
  * `formatCleanMerchantResponse` में `gstOnSubscription` की वैल्यू को आउटपुट रिस्पांस में शामिल किया।
* **Kyu Change Kiya:**
  * **Validation Compliance:** यह मर्चेंट्स को गलत कॉन्फ़िगरेशन करने से रोकता है। कमीशन वाले मर्चेंट को ड्राइवर सब्सक्रिप्शन पर जीएसटी सेट करने की अनुमति नहीं मिलनी चाहिए।

---

## 3. `src/api/v1/helper/admin/commission/commission.helper.js` (Modified - संशोधित)

### 1. Explanation
Handles administration settings for commission rules charged on driver booking fares.
*(यह फ़ाइल ड्राइवरों के बुकिंग किरायों पर लगाए जाने वाले कमीशन रूल्स को मैनेज करती है।)*

### 2. Logic-Explanation in Simple Hindi
`addCommissionRule` और `updateCommissionRule` फंक्शन के शुरू होते ही सिस्टम यूजर के लॉगिन डेटा से `merchantId` निकालता है। यदि रिक्वेस्ट किसी मर्चेंट की तरफ से आई है, तो उसके प्लान की जांच होती है। अगर मर्चेंट का प्लान `SUBSCRIPTION` आधारित है, तो कमीशन की सेटिंग्स को सेव या अपडेट होने से ब्लॉक कर दिया जाता है।

### 3. Kya Change Kiya aur Kyu Change Kiya
* **Kya Change Kiya:**
  * कमीशन रूल बनाने और अपडेट करने वाले दोनों फंक्शन्स के स्टार्टिंग में मर्चेंट आईडी और मर्चेंट सास प्लान चेक करने की लॉजिक लगाई।
* **Kyu Change Kiya:**
  * **Prevent Conflict:** सब्सक्रिप्शन पर चलने वाले मर्चेंट ड्राइवर से प्रति राइड कमीशन नहीं लेते, इसलिए उनके सिस्टम में कमीशन सेटिंग्स को ब्लॉक रखना जरूरी है ताकि सेटिंग्स में कोई कन्फ्यूजन न हो।

---

## 4. `src/api/v1/helper/admin/revenue/revenue.helper.js` (Modified - संशोधित)

### 1. Explanation
Manages global platform revenue and commission rates configuration settings.
*(यह फ़ाइल सिस्टम के ग्लोबल रेवेन्यू और कमीशन रेट सेटिंग्स को कॉन्फ़िगर करने में मदद करती है।)*

### 2. Logic-Explanation in Simple Hindi
`updateCommissionRevenueConfig` में जब कोई मर्चेंट कमीशन की दरों को बदलने की कोशिश करता है, तो कोड उसके मर्चेंट प्रोफाइल को डेटाबेस से फेच करता है। अगर प्रोफाइल का प्लान सब्सक्रिप्शन वाला होता है, तो कोड कमीशन अपडेट करने की प्रोसेस को वही रोक देता है और एरर रिटर्न करता है।

### 3. Kya Change Kiya aur Kyu Change Kiya
* **Kya Change Kiya:**
  * `updateCommissionRevenueConfig` में मर्चेंट के प्लान के रेवेन्यू मॉडल को चेक करने की लॉजिक जोड़ी।
* **Kyu Change Kiya:**
  * **Business Separation:** यह मर्चेंट लेवल पर रेवेन्यू सेटिंग्स की सुरक्षा सुनिश्चित करता है, ताकि सब्सक्रिप्शन वाले मर्चेंट्स गलती से भी ग्लोबल कमीशन सेटिंग्स को मॉडिफाई न कर पाएं।

---

## 5. `src/api/v1/helper/driver/common/driverContext.helper.js` (Modified - संशोधित)

### 1. Explanation
Resolves and validates the driver's session context and loaded profile attributes.
*(यह फ़ाइल ड्राइवर के ऑथेंटिकेशन और उसकी प्रोफाइल के डेटा को वैलिडेट करने का काम करती है।)*

### 2. Logic-Explanation in Simple Hindi
जब ड्राइवर का प्रोफाइल डेटाबेस से फेच किया जाता है, तो उसमें सिर्फ सिलेक्टेड फील्ड्स ही लोड होती हैं। ड्राइवर के सब्सक्रिप्शन की जांच करने के लिए हमने क्वेरी प्रोजेक्शन में बदलाव करके ड्राइवर के प्रोफाइल टेबल से `subscriptionExpiresAt` फील्ड को भी सिलेक्टेड लिस्ट में शामिल कर दिया।

### 3. Kya Change Kiya aur Kyu Change Kiya
* **Kya Change Kiya:**
  * `getDriverProfileById` की `select` लिस्ट में `subscriptionExpiresAt: true` जोड़ा।
* **Kyu Change Kiya:**
  * **Dependency Loading:** ड्राइवर के ऑनलाइन जाने या स्टेटस चेक करने के समय उसकी सब्सक्रिप्शन एक्सपायरी डेट की जांच जरूरी थी। इसके बिना सिस्टम एक्सपायरी चेक नहीं कर पाता।

---

## 6. `src/api/v1/helper/driver/driverProfile/driverStatus.helper.js` (Modified - संशोधित)

### 1. Explanation
Controls driver online/offline availability states and writes activity logs.
*(यह फ़ाइल ड्राइवर के ऑनलाइन/ऑफलाइन स्टेटस और उनकी एक्टिविटी लॉग्स को कंट्रोल करती है।)*

### 2. Logic-Explanation in Simple Hindi
जब ड्राइवर ऑनलाइन जाने के लिए स्टेटस टॉगल करता है, तो `toggleDriverStatusHelper` के अंदर कोड चेक करता है कि ड्राइवर किस मर्चेंट के साथ जुड़ा है। फिर मर्चेंट के सास प्लान को फेच किया जाता है। अगर मर्चेंट का रेवेन्यू मॉडल `SUBSCRIPTION` है, तो कोड ड्राइवर प्रोफाइल की `subscriptionExpiresAt` की तुलना वर्तमान समय (`new Date()`) से करता है। यदि डेट एक्सपायर हो चुकी है या नल है, तो ऑनलाइन जाने की अनुमति नहीं मिलती।

### 3. Kya Change Kiya aur Kyu Change Kiya
* **Kya Change Kiya:**
  * `toggleDriverStatusHelper` में `isOnline` ब्लॉक के अंदर मर्चेंट सास प्लान चेक और ड्राइवर की `subscriptionExpiresAt` के वैलिडेशन की कंडीशन लगाई।
* **Kyu Change Kiya:**
  * **Billing Enforcement:** ड्राइवरों को बिना फीस (सब्सक्रिप्शन) चुकाए काम करने से रोकने के लिए यह ऑनलाइन ब्लॉकिंग लॉजिक जरूरी था।

---

## 7. `src/api/v1/helper/common/settlement/platformSettlement.helper.js` (Modified - संशोधित)

### 1. Explanation
Processes the financial settlement splits (commission and driver net share) when a booking is completed.
*(बुकिंग पूरी होने पर ड्राइवर के हिस्से और मर्चेंट/सिस्टम के कमीशन के बंटवारे को प्रोसेस करती है।)*

### 2. Logic-Explanation in Simple Hindi
राइड पूरी होने पर `settleBookingCommission` फंक्शन चलता है जो कुल किराए से कमीशन और टैक्स कैलकुलेट करता है। हमने इसमें लॉजिक जोड़ी कि यदि बुकिंग के मर्चेंट का प्लान `SUBSCRIPTION` मॉडल का है, तो कमीशन की रकम (`commissionAmount`) और कमीशन पर लगने वाला जीएसटी (`commissionGstAmount`) दोनों को `0` कर दिया जाए, जिससे पूरा किराया ड्राइवर के वॉलेट में क्रेडिट हो।

### 3. Kya Change Kiya aur Kyu Change Kiya
* **Kya Change Kiya:**
  * `settleBookingCommission` में कमीशन और टैक्स कैलकुलेशन से पहले मर्चेंट रेवेन्यू मॉडल को चेक करके कमीशन अमाउंट को `0` करने की लॉजिक लगाई।
* **Kyu Change Kiya:**
  * **No Commission on Subscriptions:** जब ड्राइवर पहले ही मंथली/वीकली सब्सक्रिप्शन फीस दे चुका है, तो मर्चेंट को उसकी राइड से कमीशन नहीं मिलना चाहिए। इससे ड्राइवर को राइड का पूरा (100%) किराया मिलता है।

---

## 8. `src/api/v1/routes/merchant/merchant.routes.js` & `src/api/v1/index.js` (Modified - संशोधित)

### 1. Explanation
Mount and route incoming HTTP requests to their respective merchant and driver endpoints.
*(ये फ़ाइलें आने वाली एपीआई रिक्वेस्ट्स को उनके संबंधित राउटर्स और कंट्रोलर्स तक पहुँचाती हैं।)*

### 2. Logic-Explanation in Simple Hindi
मर्चेंट और ड्राइवर के लिए बनाई गई नई सब्सक्रिप्शन फाइलों के राउट्स को मुख्य एपीआई रूट फाइलों में इंपोर्ट किया गया। मर्चेंट के राउट्स को `/merchant/driver-subscriptions` पर और ड्राइवर के राउट्स को `/driverSubscription` पाथ पर मैप किया गया।

### 3. Kya Change Kiya aur Kyu Change Kiya
* **Kya Change Kiya:**
  * `merchantDriverSubscriptionRoutes` और `driverSubscriptionRoutes` को इंपोर्ट करके क्रमशः `merchant.routes.js` और `src/api/v1/index.js` में माउंट किया।
* **Kyu Change Kiya:**
  * **API Exposure:** नई बनाई गई एपीआई को पब्लिक या प्राइवेट कॉल्स के लिए लाइव करने के लिए राउट्स माउंट करना अनिवार्य था।

---

## 9. `src/api/v1/helper/merchant/driverSubscription/driverSubscription.helper.js` (Created - नई फ़ाइल)

### 1. Explanation
Provides CRUD operations and validation rules for driver subscription plans managed by merchants.
*(मर्चेंट द्वारा ड्राइवरों के सब्सक्रिप्शन प्लान्स को मैनेज करने वाली फ़ाइल।)*

### 2. Logic-Explanation in Simple Hindi
* **Create:** मर्चेंट का रेवेन्यू मॉडल चेक करता है, फिर इनपुट किए गए गाड़ी के प्रकार और शहर-राज्य-देश की जांच करता है। सब सही होने पर नया प्लान सेव करता है।
* **Get All:** मर्चेंट आईडी के आधार पर प्लान्स की लिस्ट फेच करता है।
* **Get Details & Update:** स्पेसिफिक प्लान को खोजकर उसके प्राइसिंग पैरामीटर्स को अपडेट करता है।
* **Delete:** प्लान को डेटाबेस से डिलीट करने के बजाय `isDeleted: true` (सॉफ्ट-डिलीट) करता है।
* **Purchases:** मर्चेंट के अंतर्गत आने वाले ड्राइवरों द्वारा खरीदे गए सब्सक्रिप्शन की लिस्ट दिखाता है।

### 3. Kya Change Kiya aur Kyu Change Kiya
* **Kya Change Kiya:**
  * यह नई हेल्पर फ़ाइल बनाई गई है जिसमें मर्चेंट के ड्राइवर सब्सक्रिप्शन के सारे डेटाबेस ऑपरेशन्स लिखे गए हैं।
* **Kyu Change Kiya:**
  * **Modularity:** मर्चेंट की ड्राइवर सब्सक्रिप्शन लॉजिक को अलग रखने के लिए इसे एक इंडिपेंडेंट मॉड्यूल की तरह बनाया गया।

---

## 10. `src/api/v1/controller/merchant/driverSubscription/driverSubscription.controller.js` (Created - नई फ़ाइल)

### 1. Explanation
Receives HTTP requests from the merchant dashboard and routes them to the merchant driver subscription helper.
*(मर्चेंट डैशबोर्ड से आने वाली रिक्वेस्ट्स को हेल्पर तक भेजने का काम करता है।)*

### 2. Logic-Explanation in Simple Hindi
यह कंट्रोलर मर्चेंट लॉगिन सेशन से `req.merchantId` निकालता है। यदि मर्चेंट आईडी नहीं मिलती तो एरर भेजता है। मर्चेंट आईडी मिलने पर रिक्वेस्ट की बॉडी या क्वेरी पैरामीटर्स को हेल्पर के पास भेजता है और उसका रिस्पॉन्स क्लाइंट को रिटर्न करता है।

### 3. Kya Change Kiya aur Kyu Change Kiya
* **Kya Change Kiya:**
  * नई कंट्रोलर फ़ाइल बनाई जिसमें `createPlan`, `getPlans`, `getPlanDetails`, `updatePlan`, `deletePlan` और `getPurchases` फंक्शन्स एक्सपोर्ट किए गए।
* **Kyu Change Kiya:**
  * **MVC Architecture:** राउट्स और डेटाबेस लॉजिक के बीच एक क्लीन कंट्रोलर लेयर बनाने के लिए।

---

## 11. `src/api/v1/routes/merchant/driverSubscription/merchantDriverSubscription.routes.js` (Created - नई फ़ाइल)

### 1. Explanation
Defines security middlewares and routes for merchant driver subscription actions.
*(मर्चेंट ड्राइवर सब्सक्रिप्शन के एपीआई पाथ्स और उनकी सुरक्षा अनुमतियों को सेट करता है।)*

### 2. Logic-Explanation in Simple Hindi
यह राउट फ़ाइल चेक करती है कि रिक्वेस्ट करने वाला यूजर ऑथेंटिकेटेड है या नहीं, उसका मर्चेंट एक्टिव है या नहीं, और उसके पास `DRIVER_MANAGEMENT` मॉड्यूल का एक्सेस है या नहीं। ये सब सही होने पर ही कंट्रोलर के फंक्शन्स को कॉल किया जाता है।

### 3. Kya Change Kiya aur Kyu Change Kiya
* **Kya Change Kiya:**
  * यह नई राउट फ़ाइल बनाई गई जिसमें ऑथेंटिकेशन और परमिशन मिडलवेयर्स को लागू किया गया।
* **Kyu Change Kiya:**
  * **API Authorization:** यह सुनिश्चित करने के लिए कि मर्चेंट के अलावा कोई बाहरी व्यक्ति प्लान्स को क्रिएट या डिलीट न कर सके।

---

## 12. `src/api/v1/helper/driver/subscription/driverSubscription.helper.js` (Created - नई फ़ाइल)

### 1. Explanation
Manages driver-side subscription details, checks plan eligibility, and processes wallet-based subscription buying.
*(ड्राइवर साइड से उपलब्ध प्लान्स की लिस्ट दिखाने और वॉलेट से पैसे काट कर सब्सक्रिप्शन एक्टिव करने का काम करती है।)*

### 2. Logic-Explanation in Simple Hindi
* **Available Plans:** ड्राइवर की प्रोफाइल से उसका शहर और गाड़ी की श्रेणी निकालकर मैचिंग एक्टिव प्लान्स डेटाबेस से लोड करता है।
* **Purchase:** ड्राइवर के वॉलेट का बैलेंस चेक करता है। मर्चेंट के प्रोफाइल से जीएसटी कैलकुलेट करता है। बैलेंस अधिक होने पर वॉलेट डेबिट करता है, डेबit ट्रांजैक्शन लॉग करता है, ड्राइवर प्रोफाइल की `subscriptionExpiresAt` डेट को सिलेक्टेड पैकेज (Daily/Weekly/Monthly) के हिसाब से बढ़ाता है और परचेज लॉग क्रिएट करता है। यह सब एक डेटाबेस ट्रांजैक्शन में होता है।
* **Active Plan:** ड्राइवर के एक्टिव परचेज रिकॉर्ड को फेच करता है।

### 3. Kya Change Kiya aur Kyu Change Kiya
* **Kya Change Kiya:**
  * नई ड्राइवर हेल्पर फ़ाइल बनाई गई जिसमें वॉलेट डिडक्शन और वैलिडिटी एक्सटेंशन की लॉजिक लिखी गई।
* **Kyu Change Kiya:**
  * **Driver Subscription Engine:** ड्राइवरों के लिए एक ऑटोमेटेड और सिक्योर परचेज फ्लो तैयार करने के लिए।

---

## 13. `src/api/v1/controller/driver/subscription/driverSubscription.controller.js` (Created - नई फ़ाइल)

### 1. Explanation
Maps driver HTTP requests to driver subscription helper actions.
*(ड्राइवर ऍप की रिक्वेस्ट्स को ड्राइवर सब्सक्रिप्शन हेल्पर तक पहुँचाता है।)*

### 2. Logic-Explanation in Simple Hindi
ड्राइवर के लॉग-इन सेशन से `req.user.uid` (ड्राइवर आईडी) और `req.merchantId` निकालता है। यदि ऑथेंटिकेशन सही है, तो रिक्वेस्ट डेटा को ड्राइवर सब्सक्रिप्शन हेल्पर में भेजता है।

### 3. Kya Change Kiya aur Kyu Change Kiya
* **Kya Change Kiya:**
  * नई ड्राइवर कंट्रोलर फ़ाइल बनाई जिसमें `getAvailable`, `purchase`, और `getActive` एक्शन्स एक्सपोर्ट किए गए।
* **Kyu Change Kiya:**
  * **Driver API Handlers:** ड्राइवर एप की एपीआई कॉल्स के लिए क्लीन हैंडलर लेयर।

---

## 14. `src/api/v1/routes/driver/subscription/driverSubscription.routes.js` (Created - नई फ़ाइल)

### 1. Explanation
Exposes driver subscription endpoints to the mobile app router.
*(ड्राइवर मोबाइल एप्लीकेशन के लिए सब्सक्रिप्शन राउट्स को एक्सपोज करती है।)*

### 2. Logic-Explanation in Simple Hindi
ड्राइवर के लिए तीन पाथ रजिस्टर करता है: उपलब्ध प्लान्स देखने के लिए `/available` (GET), खरीदने के लिए `/purchase` (POST), और एक्टिव प्लान देखने के लिए `/active` (GET).

### 3. Kya Change Kiya aur Kyu Change Kiya
* **Kya Change Kiya:**
  * यह नई राउट फ़ाइल बनाई गई है।
* **Kyu Change Kiya:**
  * **Driver API Endpoints:** ड्राइवर एप के कॉल्स को इनेबल करने के लिए।

---

# Part 2: New Systems Details (जो नया बनाया है उसकी डिटेल्स)

## 1. Database Model (Schema) Structure

### Model: `DriverSubscriptionPlan`
मर्चेंट अपने ड्राइवरों के लिए जो प्लान्स सेट करेगा, उसका स्ट्रक्चर:
- **`id` (String UUID):** Primary Key.
- **`merchantId` (String):** मर्चेंट की यूनिक आईडी (Foreign Key).
- **`vehicleCategoryId` (String):** किस गाड़ी के लिए यह प्लान है (Foreign Key to `VehicleCategory`).
- **`countryId` (String), `stateId` (String), `cityId` (String):** प्लान किस एरिया के ड्राइवरों के लिए लागू होगा (Foreign Keys to Location tables).
- **`dailyPrice` (Decimal, Nullable):** 1 दिन की फीस।
- **`weeklyPrice` (Decimal, Nullable):** 7 दिन की फीस।
- **`monthlyPrice` (Decimal, Nullable):** 30 दिन की फीस।
- **`description` (String, Nullable):** प्लान की डिटेल्स।
- **`isActive` (Boolean):** प्लान अभी एक्टिव है या नहीं।
- **`isDeleted` (Boolean):** प्लान सॉफ्ट-डिलीटेड है या नहीं।

### Model: `DriverSubscriptionPurchase`
ड्राइवर जब प्लान खरीदेगा, तो उसका रिकॉर्ड इस टेबल में बनेगा:
- **`id` (String UUID):** Primary Key.
- **`driverId` (String):** ड्राइवर की प्रोफाइल आईडी (Foreign Key to `DriverProfile`).
- **`subscriptionPlanId` (String):** कौन सा प्लान खरीदा गया (Foreign Key to `DriverSubscriptionPlan`).
- **`merchantId` (String):** मर्चेंट की आईडी (Foreign Key).
- **`type` (Enum):** `DAILY`, `WEEKLY`, या `MONTHLY`.
- **`pricePaid` (Decimal):** बेस प्राइस कितना पे किया।
- **`gstPaid` (Decimal):** कितना टैक्स लगा।
- **`startDate` (DateTime):** सब्सक्रिप्शन कब शुरू हुआ।
- **`endDate` (DateTime):** सब्सक्रिप्शन कब एक्सपायर होगा।
- **`status` (String):** `ACTIVE`, `EXPIRED`, या `CANCELLED`.

---

## 2. API Specifications & Contracts

### A. Merchant-Facing APIs

#### 1. Create a Plan
- **Endpoint:** `POST /api/v1/merchant/driver-subscriptions/plans`
- **Request Body (क्या डेटा लेता है):**
  ```json
  {
    "vehicleCategoryId": "vc-uuid-1234",
    "countryId": "IND",
    "stateId": "state-uuid-5678",
    "cityId": "city-uuid-9012",
    "dailyPrice": 50,
    "weeklyPrice": 300,
    "monthlyPrice": 1000,
    "description": "Premium Local Ride Plan"
  }
  ```
- **Response Payload (क्या डेटा भेजता है):**
  ```json
  {
    "status": true,
    "message": "Driver subscription plan created successfully.",
    "data": {
      "id": "plan-uuid-9999",
      "merchantId": "merchant-uuid-7777",
      "vehicleCategoryId": "vc-uuid-1234",
      "countryId": "IND",
      "stateId": "state-uuid-5678",
      "cityId": "city-uuid-9012",
      "dailyPrice": 50,
      "weeklyPrice": 300,
      "monthlyPrice": 1000,
      "description": "Premium Local Ride Plan",
      "isActive": true,
      "isDeleted": false,
      "createdAt": "2026-08-20T12:00:00.000Z",
      "updatedAt": "2026-08-20T12:00:00.000Z"
    }
  }
  ```

#### 2. Get All Plans
- **Endpoint:** `GET /api/v1/merchant/driver-subscriptions/plans`
- **Request Query Parameters (क्या फ़िल्टर लेता है):**
  - `isActive` (String: `"true"` / `"false"`)
  - `cityId` (String: UUID)
  - `vehicleCategoryId` (String: UUID)
- **Response Payload (क्या डेटा भेजता है):**
  ```json
  {
    "status": true,
    "message": "Driver subscription plans fetched successfully.",
    "data": [
      {
        "id": "plan-uuid-9999",
        "dailyPrice": 50,
        "weeklyPrice": 300,
        "monthlyPrice": 1000,
        "isActive": true,
        "vehicleCategory": { "id": "vc-uuid-1234", "name": "Sedan" },
        "city": { "id": "city-uuid-9012", "name": "Mumbai" }
      }
    ]
  }
  ```

#### 3. Update a Plan
- **Endpoint:** `PUT /api/v1/merchant/driver-subscriptions/plans/:id`
- **Request Body (क्या डेटा लेता है):**
  ```json
  {
    "dailyPrice": 55,
    "isActive": true
  }
  ```
- **Response Payload (क्या डेटा भेजता है):**
  ```json
  {
    "status": true,
    "message": "Driver subscription plan updated successfully.",
    "data": {
      "id": "plan-uuid-9999",
      "dailyPrice": 55,
      "weeklyPrice": 300,
      "monthlyPrice": 1000,
      "isActive": true
    }
  }
  ```

#### 4. Delete a Plan
- **Endpoint:** `DELETE /api/v1/merchant/driver-subscriptions/plans/:id`
- **Response Payload (क्या डेटा भेजता है):**
  ```json
  {
    "status": true,
    "message": "Driver subscription plan deleted successfully."
  }
  ```

#### 5. Get Purchase Transactions
- **Endpoint:** `GET /api/v1/merchant/driver-subscriptions/purchases`
- **Response Payload (क्या डेटा भेजता है):** Lists all purchases with driver profile name, plan name, price, tax (GST) paid, start date, and end date.

---

### B. Driver-Facing APIs

#### 1. Available Subscriptions
- **Endpoint:** `GET /api/v1/driverSubscription/available`
- **Request Context:** Requires Driver Auth token. Automatically filters by driver's city and vehicle.
- **Response Payload (क्या डेटा भेजता है):**
  ```json
  {
    "status": true,
    "message": "Available driver subscription plans fetched successfully.",
    "data": [
      {
        "id": "plan-uuid-9999",
        "dailyPrice": 50,
        "weeklyPrice": 300,
        "monthlyPrice": 1000,
        "description": "Premium Local Ride Plan"
      }
    ]
  }
  ```

#### 2. Purchase Subscription
- **Endpoint:** `POST /api/v1/driverSubscription/purchase`
- **Request Body (क्या डेटा लेता है):**
  ```json
  {
    "planId": "plan-uuid-9999",
    "type": "WEEKLY"
  }
  ```
- **Response Payload (क्या डेटा भेजता है):**
  ```json
  {
    "status": true,
    "message": "Successfully purchased WEEKLY subscription. Valid till: 2026-08-27",
    "data": {
      "id": "purchase-uuid-1111",
      "driverId": "driver-uid-xxxx",
      "subscriptionPlanId": "plan-uuid-9999",
      "type": "WEEKLY",
      "pricePaid": 300,
      "gstPaid": 54,
      "startDate": "2026-08-20T12:00:00.000Z",
      "endDate": "2026-08-27T12:00:00.000Z",
      "status": "ACTIVE"
    }
  }
  ```

#### 3. Fetch Active Subscription
- **Endpoint:** `GET /api/v1/driverSubscription/active`
- **Response Payload (क्या डेटा भेजता है):** Returns current active plan purchases details, base price, tax, and validation interval.
