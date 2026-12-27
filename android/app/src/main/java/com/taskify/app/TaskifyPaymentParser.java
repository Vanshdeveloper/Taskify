package com.taskify.app;

import java.text.DecimalFormat;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Pure JVM-testable on-device parser & deduplicator for payment notifications.
 * Zero network calls, zero SMS permissions, zero background polling.
 */
public final class TaskifyPaymentParser {

    public static final String KEY_ENABLED = "payment_listener_enabled";
    public static final String KEY_AUTO_LOG = "payment_listener_auto_log";
    public static final String KEY_RECENT_FINGERPRINTS = "payment_recent_fingerprints_json";
    public static final String KEY_PENDING_ACTIONS = "pending_actions";
    public static final String KEY_SERVICE_CONNECTED = "payment_listener_connected";
    public static final String KEY_LAST_EVENT_PKG = "payment_last_event_pkg";
    public static final String KEY_LAST_EVENT_TS = "payment_last_event_ts";
    public static final String KEY_LAST_DETECTED_SUMMARY = "payment_last_detected_summary";
    public static final String KEY_LAST_DETECTED_TS = "payment_last_detected_ts";

    public static final long DEDUPE_WINDOW_MS = 120_000L; // 2 minutes
    private static final long PRUNE_WINDOW_MS = 600_000L; // 10 minutes
    private static final int MAX_FINGERPRINTS = 30;
    public static final int MAX_PENDING_ACTIONS = 40;

    private static final Set<String> ALLOWLISTED_PACKAGES = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
            // UPI & Wallets
            "com.google.android.apps.nbu.paisa.user",
            "com.google.android.apps.nbu.paisa.merchant",
            "com.google.android.apps.walletnfcrel",
            "com.phonepe.app",
            "com.phonepe.app.business",
            "net.one97.paytm",
            "com.paytm.business",
            "in.org.npci.upiapp",
            "in.amazon.mShop.android.shopping",
            "com.dreamplug.androidapp",
            "com.cred.club",
            "com.mobikwik_new",
            "com.mobikwik.app",
            "com.freecharge.android",
            "com.myairtelapp",
            "com.naviapp",
            "com.jio.myjio",
            "com.samsung.android.spay",
            "com.samsung.android.spaymini",
            "com.sliceit.android",
            "com.jupiter.app",
            "com.fampay.in",
            "com.epifi.paisa",
            "com.fi.money",
            "com.onecard.app",
            "com.niyo.global",
            "com.bharatpe.app",
            "money.super.payments",
            "com.paypal.android.p2pmobile",
            "com.venmo",
            // SMS apps (catches bank transaction SMS alerts via NotificationListener without READ_SMS)
            "com.google.android.apps.messaging",
            "com.samsung.android.messaging",
            "com.android.mms",
            "com.android.mms.service",
            "com.android.messaging",
            "com.miui.mms",
            "com.oneplus.mms",
            "com.coloros.mms",
            "com.oppo.mms",
            "com.vivo.mms",
            "com.vivo.message",
            "com.microsoft.android.smsorganizer",
            "com.truecaller",
            // Major banking apps
            "com.snapwork.hdfc",
            "com.hdfcbank.payzapp",
            "com.hdfcbank.android.now",
            "com.enstage.wibmo.hdfc",
            "com.csam.icici.bank.imobile",
            "com.icicibank.pockets",
            "com.sbi.lotusintouch",
            "com.sbi.SBIFreedomPlus",
            "com.sbi.upi",
            "com.Version1",
            "com.axis.mobile",
            "com.axis.mobile.upi",
            "com.upi.axispay",
            "com.msf.kbank.mobile",
            "com.kotak.bank",
            "com.kotak811mobilebankingapp.instantsavingsupiscanandpayrecharge",
            "com.idfcfirstbank.optimus",
            "com.indusind.mobile",
            "com.indusind.indusmobile",
            "com.fss.pnbpsp",
            "com.bob.mconnect",
            "in.co.bankofbaroda.mconnect",
            "com.canarabank.mobility",
            "com.bankofindia.boi",
            "com.unionbank.ecommerce.mobile.android",
            "com.indianbank.indsmart",
            "com.yesbank.yesmobile",
            "com.rblbank.mobank",
            "com.sc.in.mobile",
            "com.hsbc.hsbcindia",
            "com.fedmobile",
            "com.chase.sig.android",
            "com.citi.citimobile",
            "com.revolut.revolut",
            "com.monzo.android",
            "com.nubank.nu"
    )));

    private static final String[] ALLOWLIST_TOKENS = new String[]{
            ".mms",
            ".messaging",
            ".message",
            "hdfc",
            "icici",
            "axisbank",
            "kotak",
            "paytm",
            "phonepe",
            "paisa",
            ".upi",
            "bhim",
            "fampay",
            "mobikwik",
            "freecharge",
            "onecard",
            "epifi",
            "bank"
    };

    private static final String[] HARD_IGNORE_PHRASES = new String[]{
            "otp",
            "one time password",
            "one-time password",
            "verification code",
            "security code",
            "do not share",
            "payment request",
            "collect request",
            "requested money",
            "has requested",
            "request from",
            "auto-pay mandate",
            "mandate created",
            "failed",
            "declined",
            "unsuccessful",
            "insufficient",
            "cannot be processed",
            "not completed"
    };

    private static final String[] SOFT_PROMO_PHRASES = new String[]{
            "cashback offer",
            "pre-approved",
            "preapproved",
            "apply now",
            "win up to",
            "voucher",
            "coupon",
            "discount",
            "loan offer",
            "limit increased",
            "reward points",
            "scratch card",
            "flat rs",
            "flat ₹",
            "get ₹",
            "earn ₹",
            "unlock ₹",
            "reminder",
            "due soon",
            "kyc"
    };

    private static final Pattern STRONG_TX_PATTERN = Pattern.compile(
            "\\b(?:debited|credited|withdrawn|deposited|deducted|spent|paid\\s+(?:₹|rs\\.?|inr|\\$|usd|€|eur|£|gbp|aed|[0-9])|sent\\s+(?:₹|rs\\.?|inr|\\$|usd|€|eur|£|gbp|aed|[0-9])|received\\s+(?:₹|rs\\.?|inr|\\$|usd|€|eur|£|gbp|aed|[0-9])|paid\\s+you|sent\\s+you|payment\\s+of|txn\\s+of|transaction\\s+of)\\b",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern PREFIX_AMOUNT_PATTERN = Pattern.compile(
            "(?:₹|\\bRs\\.?|\\bINR|\\$|\\bUSD|€|\\bEUR|£|\\bGBP|\\bAED)\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern SUFFIX_AMOUNT_PATTERN = Pattern.compile(
            "\\b([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*(?:INR|USD|EUR|GBP|AED)\\b",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern BANK_VERB_AMOUNT_PATTERN = Pattern.compile(
            "\\b(?:debited|credited)\\s+(?:by|for|with)\\s+([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\b",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern DEBIT_PATTERN = Pattern.compile(
            "\\b(?:paid|debited|sent|spent|purchase|purchased|withdrawn|charged|transferred|deducted|payment\\s+of|txn\\s+of|transaction\\s+of)\\b",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern CREDIT_PATTERN = Pattern.compile(
            "\\b(?:received|credited|refund|refunded|deposited|paid\\s+you|sent\\s+you|money\\s+received)\\b",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern CARD_PATTERN = Pattern.compile(
            "\\b(?:credit\\s+card|debit\\s+card|card\\s+ending|card\\s+xx|visa|mastercard|rupay|pos|atm)\\b",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern PAYEE_PATTERN = Pattern.compile(
            "\\b(?:paid\\s+to|sent\\s+to|transferred\\s+to|spent\\s+at|purchase\\s+at|received\\s+from|credited\\s+by|refund\\s+from|from|to|at|towards|vpa|info[:\\s-]+)\\s+([A-Za-z0-9@._&' -]{2,48})",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern PAYEE_STOP_PATTERN = Pattern.compile(
            "\\s+(?:on|via|using|ref|utr|upi|bal|avl|avbl|available|dated|txn|a/c|acct|account|card|ending|bank|with|for|if\\s+not)\\b.*$",
            Pattern.CASE_INSENSITIVE
    );

    public static final class ParsedPayment {
        public final double amount;
        public final String type; // "expense" | "income"
        public final String description;
        public final String paymentMethod; // "card" | "transfer"
        public final long timestamp;
        public final String sourcePackage;

        public ParsedPayment(
                double amount,
                String type,
                String description,
                String paymentMethod,
                long timestamp,
                String sourcePackage
        ) {
            this.amount = amount;
            this.type = type;
            this.description = description;
            this.paymentMethod = paymentMethod;
            this.timestamp = timestamp;
            this.sourcePackage = sourcePackage;
        }
    }

    private TaskifyPaymentParser() {}

    public static boolean isAllowlistedPackage(String packageName) {
        if (packageName == null) return false;
        String pkg = packageName.trim();
        if (pkg.isEmpty()) return false;
        if (ALLOWLISTED_PACKAGES.contains(pkg)) return true;
        String lower = pkg.toLowerCase(Locale.US);
        if (lower.contains("taskify")) return false;
        for (String token : ALLOWLIST_TOKENS) {
            if (lower.contains(token)) {
                return true;
            }
        }
        return false;
    }

    public static boolean isSpamOrIgnored(String text) {
        if (text == null || text.trim().isEmpty()) return true;
        String lower = text.toLowerCase(Locale.US);
        for (String phrase : HARD_IGNORE_PHRASES) {
            if (lower.contains(phrase)) {
                return true;
            }
        }
        boolean hasStrongCompletedTx = STRONG_TX_PATTERN.matcher(text).find();
        if (!hasStrongCompletedTx) {
            for (String phrase : SOFT_PROMO_PHRASES) {
                if (lower.contains(phrase)) {
                    return true;
                }
            }
        }
        return false;
    }

    public static ParsedPayment parseTransaction(
            String packageName,
            String title,
            String body,
            long nowWallTs
    ) {
        if (!isAllowlistedPackage(packageName)) return null;

        String cleanTitle = title != null ? title.trim() : "";
        String cleanBody = body != null ? body.trim() : "";
        String combined = (cleanTitle + " " + cleanBody).trim();
        if (combined.isEmpty() || isSpamOrIgnored(combined)) {
            return null;
        }

        Double amount = extractAmount(combined);
        if (amount == null || amount <= 0d || amount > 10_000_000d) {
            return null;
        }

        String type = detectDirection(combined);
        if (type == null) {
            return null;
        }

        String paymentMethod = CARD_PATTERN.matcher(combined).find() ? "card" : "transfer";
        String description = extractDescription(cleanTitle, cleanBody, type, paymentMethod);
        return new ParsedPayment(amount, type, description, paymentMethod, nowWallTs, packageName);
    }

    static Double extractAmount(String text) {
        Matcher prefix = PREFIX_AMOUNT_PATTERN.matcher(text);
        String raw = null;
        if (prefix.find()) {
            raw = prefix.group(1);
        } else {
            Matcher suffix = SUFFIX_AMOUNT_PATTERN.matcher(text);
            if (suffix.find()) {
                raw = suffix.group(1);
            } else {
                Matcher verb = BANK_VERB_AMOUNT_PATTERN.matcher(text);
                if (verb.find()) {
                    raw = verb.group(1);
                }
            }
        }
        if (raw == null) return null;
        try {
            double val = Double.parseDouble(raw.replace(",", ""));
            if (Double.isNaN(val) || Double.isInfinite(val)) return null;
            return Math.round(val * 100.0d) / 100.0d;
        } catch (NumberFormatException ignored) {
            return null;
        }
    }

    static String detectDirection(String text) {
        String lower = text.toLowerCase(Locale.US);
        if (lower.contains("paid you") || lower.contains("sent you") || lower.contains("money received")) {
            return "income";
        }

        boolean debitFromAcct = lower.contains("debited from") || lower.contains("debited by")
                || lower.contains("debited for") || lower.contains("spent on") || lower.contains("withdrawn from");
        boolean creditToAcct = lower.contains("credited to your") || lower.contains("credited to a/c")
                || lower.contains("credited to acct") || lower.contains("credited into");

        if (debitFromAcct && !creditToAcct) return "expense";
        if (creditToAcct && !debitFromAcct) return "income";

        Matcher creditMatch = CREDIT_PATTERN.matcher(lower);
        Matcher debitMatch = DEBIT_PATTERN.matcher(lower);
        boolean hasCredit = creditMatch.find();
        boolean hasDebit = debitMatch.find();

        if (hasCredit && hasDebit) {
            return creditMatch.start() < debitMatch.start() ? "income" : "expense";
        }
        if (hasCredit) return "income";
        if (hasDebit) return "expense";
        return null;
    }

    static String extractDescription(String title, String body, String type, String paymentMethod) {
        String source = body.isEmpty() ? title : body;
        Matcher m = PAYEE_PATTERN.matcher(source);
        while (m.find()) {
            String candidate = cleanupPayee(m.group(1));
            if (isUsefulPayee(candidate)) {
                return candidate;
            }
        }

        if (!title.isEmpty()) {
            String cleanedTitle = cleanupPayee(
                    title.replaceAll("(?i)\\b(?:payment|paid|received|credited|debited|alert|notification|transaction|txn)\\b", " ")
            );
            if (isUsefulPayee(cleanedTitle) && !cleanedTitle.matches(".*\\d{4,}.*")) {
                return cleanedTitle;
            }
        }

        if ("income".equals(type)) return "Payment received";
        return "card".equals(paymentMethod) ? "Card payment" : "UPI payment";
    }

    private static String cleanupPayee(String raw) {
        if (raw == null) return "";
        String trimmed = raw.trim().replaceAll("\\s+", " ");
        trimmed = trimmed.replaceAll("\\.\\s+.*$", "");
        trimmed = PAYEE_STOP_PATTERN.matcher(trimmed).replaceAll("");
        trimmed = trimmed.replaceAll("^[\\s:.,-]+|[\\s:.,-]+$", "").trim();
        if (trimmed.length() > 42) {
            trimmed = trimmed.substring(0, 42).trim();
        }
        return trimmed;
    }

    private static boolean isUsefulPayee(String candidate) {
        if (candidate == null || candidate.length() < 2) return false;
        String lower = candidate.toLowerCase(Locale.US);
        if (lower.startsWith("your ") || lower.startsWith("a/c") || lower.startsWith("acct")
                || lower.startsWith("account") || lower.equals("you") || lower.equals("rs")
                || lower.equals("inr") || lower.equals("upi") || lower.equals("card")
                || lower.matches("^x+[0-9]+$") || lower.matches("^[0-9]+$")) {
            return false;
        }
        return true;
    }

    public static boolean isDuplicateTransaction(
            String recentJson,
            double amount,
            String type,
            long nowWallTs
    ) {
        if (recentJson == null || recentJson.trim().isEmpty()) return false;
        try {
            JSONArray arr = new JSONArray(recentJson);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject obj = arr.optJSONObject(i);
                if (obj == null) continue;
                double recAmount = obj.optDouble("amount", -1d);
                String recType = obj.optString("type", "");
                long recTs = obj.optLong("ts", 0L);
                if (Math.abs(recAmount - amount) < 0.01d
                        && recType.equals(type)
                        && Math.abs(nowWallTs - recTs) <= DEDUPE_WINDOW_MS) {
                    return true;
                }
            }
        } catch (Exception ignored) {}
        return false;
    }

    public static String appendRecentFingerprint(
            String recentJson,
            double amount,
            String type,
            long nowWallTs
    ) {
        JSONArray next = new JSONArray();
        try {
            if (recentJson != null && !recentJson.trim().isEmpty()) {
                JSONArray existing = new JSONArray(recentJson);
                for (int i = 0; i < existing.length(); i++) {
                    JSONObject obj = existing.optJSONObject(i);
                    if (obj == null) continue;
                    long ts = obj.optLong("ts", 0L);
                    if (nowWallTs - ts <= PRUNE_WINDOW_MS && ts <= nowWallTs + PRUNE_WINDOW_MS) {
                        next.put(obj);
                    }
                }
            }
            JSONObject entry = new JSONObject();
            entry.put("amount", Math.round(amount * 100.0d) / 100.0d);
            entry.put("type", type);
            entry.put("ts", nowWallTs);
            next.put(entry);
            while (next.length() > MAX_FINGERPRINTS) {
                next.remove(0);
            }
        } catch (Exception ignored) {}
        return next.toString();
    }

    public static String formatAmount(double amount) {
        if (Math.abs(amount - Math.rint(amount)) < 0.005d) {
            return new DecimalFormat("#,##0").format(amount);
        }
        return new DecimalFormat("#,##0.00").format(amount);
    }

    public static String formatConfirmTitle(ParsedPayment payment, String currencySymbol) {
        String sym = (currencySymbol == null || currencySymbol.trim().isEmpty()) ? "\u20B9" : currencySymbol.trim();
        String verb = "income".equals(payment.type) ? "Received" : "Spent";
        return verb + " " + sym + formatAmount(payment.amount) + " \u00B7 " + payment.description;
    }

    public static JSONObject buildAddPaymentAction(
            String txId,
            double amount,
            String type,
            String description,
            String paymentMethod,
            long timestamp
    ) throws Exception {
        JSONObject obj = new JSONObject();
        obj.put("action", "add-payment");
        obj.put("id", txId);
        obj.put("amount", Math.round(amount * 100.0d) / 100.0d);
        obj.put("type", "income".equals(type) ? "income" : "expense");
        obj.put("note", description != null ? description : "Payment");
        obj.put("paymentMethod", "card".equals(paymentMethod) ? "card" : "transfer");
        obj.put("timestamp", timestamp);
        return obj;
    }

    public static String appendPendingAction(String existingJson, JSONObject actionObj) {
        try {
            JSONArray arr = (existingJson != null && !existingJson.trim().isEmpty())
                    ? new JSONArray(existingJson)
                    : new JSONArray();
            arr.put(actionObj);
            while (arr.length() > MAX_PENDING_ACTIONS) {
                arr.remove(0);
            }
            return arr.toString();
        } catch (Exception ignored) {
            JSONArray fallback = new JSONArray();
            fallback.put(actionObj);
            return fallback.toString();
        }
    }

    public static String removePendingOrQueueUndo(String existingJson, String txId, long timestamp) {
        try {
            JSONArray existing = (existingJson != null && !existingJson.trim().isEmpty())
                    ? new JSONArray(existingJson)
                    : new JSONArray();
            JSONArray next = new JSONArray();
            boolean removedUnsynced = false;
            for (int i = 0; i < existing.length(); i++) {
                JSONObject obj = existing.optJSONObject(i);
                if (obj != null
                        && "add-payment".equals(obj.optString("action"))
                        && txId.equals(obj.optString("id"))) {
                    removedUnsynced = true;
                    continue;
                }
                next.put(existing.get(i));
            }
            if (!removedUnsynced) {
                JSONObject removeObj = new JSONObject();
                removeObj.put("action", "remove-tx");
                removeObj.put("id", txId);
                removeObj.put("timestamp", timestamp);
                next.put(removeObj);
            }
            while (next.length() > MAX_PENDING_ACTIONS) {
                next.remove(0);
            }
            return next.toString();
        } catch (Exception ignored) {
            return existingJson != null ? existingJson : "[]";
        }
    }
}
