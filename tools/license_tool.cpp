#include <iostream>
#include <fstream>
#include <sstream>
#include <string>
#include <vector>
#include <openssl/evp.h>
#include <openssl/rsa.h>
#include <openssl/pem.h>
#include <openssl/bio.h>
#include <openssl/err.h>
#include <openssl/sha.h>
#include <nlohmann/json.hpp>

using json = nlohmann::json;

// Base64 encode
std::string base64Encode(const unsigned char* buffer, size_t length) {
    BIO* bio = BIO_new(BIO_s_mem());
    BIO* b64 = BIO_new(BIO_f_base64());
    BIO_set_flags(b64, BIO_FLAGS_BASE64_NO_NL);
    bio = BIO_push(b64, bio);
    BIO_write(bio, buffer, static_cast<int>(length));
    BIO_flush(bio);
    BUF_MEM* bufferPtr;
    BIO_get_mem_ptr(bio, &bufferPtr);
    std::string result(bufferPtr->data, bufferPtr->length);
    BIO_free_all(bio);
    return result;
}

// Generate RSA-2048 Keypair and save to files
bool generateKeypair(const std::string& privFile, const std::string& pubFile) {
    EVP_PKEY* pkey = nullptr;
    EVP_PKEY_CTX* ctx = EVP_PKEY_CTX_new_id(EVP_PKEY_RSA, nullptr);
    if (!ctx) return false;

    if (EVP_PKEY_keygen_init(ctx) <= 0 ||
        EVP_PKEY_CTX_set_rsa_keygen_bits(ctx, 2048) <= 0 ||
        EVP_PKEY_keygen(ctx, &pkey) <= 0) {
        EVP_PKEY_CTX_free(ctx);
        return false;
    }
    EVP_PKEY_CTX_free(ctx);

    // Write private key
    BIO* privBio = BIO_new_file(privFile.c_str(), "w");
    if (!privBio) {
        EVP_PKEY_free(pkey);
        return false;
    }
    PEM_write_bio_PrivateKey(privBio, pkey, nullptr, nullptr, 0, nullptr, nullptr);
    BIO_free(privBio);

    // Write public key
    BIO* pubBio = BIO_new_file(pubFile.c_str(), "w");
    if (!pubBio) {
        EVP_PKEY_free(pkey);
        return false;
    }
    PEM_write_bio_PUBKEY(pubBio, pkey);
    BIO_free(pubBio);

    EVP_PKEY_free(pkey);
    return true;
}

// Canonicalize JSON (order keys, remove "signature")
std::string canonicalize(const json& j) {
    json canonical = json::object();
    for (auto it = j.begin(); it != j.end(); ++it) {
        if (it.key() != "signature") {
            canonical[it.key()] = it.value();
        }
    }
    return canonical.dump();
}

// Sign canonical payload
std::string signPayload(const std::string& canonicalPayload, const std::string& privKeyFile) {
    BIO* bio = BIO_new_file(privKeyFile.c_str(), "r");
    if (!bio) return "";
    EVP_PKEY* pkey = PEM_read_bio_PrivateKey(bio, nullptr, nullptr, nullptr);
    BIO_free(bio);
    if (!pkey) return "";

    EVP_MD_CTX* mdctx = EVP_MD_CTX_new();
    if (!mdctx) {
        EVP_PKEY_free(pkey);
        return "";
    }

    if (EVP_DigestSignInit(mdctx, nullptr, EVP_sha256(), nullptr, pkey) <= 0 ||
        EVP_DigestSignUpdate(mdctx, canonicalPayload.data(), canonicalPayload.size()) <= 0) {
        EVP_MD_CTX_free(mdctx);
        EVP_PKEY_free(pkey);
        return "";
    }

    size_t reqLen = 0;
    EVP_DigestSignFinal(mdctx, nullptr, &reqLen);
    std::vector<unsigned char> sig(reqLen);
    if (EVP_DigestSignFinal(mdctx, sig.data(), &reqLen) <= 0) {
        EVP_MD_CTX_free(mdctx);
        EVP_PKEY_free(pkey);
        return "";
    }

    EVP_MD_CTX_free(mdctx);
    EVP_PKEY_free(pkey);

    return base64Encode(sig.data(), reqLen);
}

int main(int argc, char* argv[]) {
    if (argc < 2) {
        std::cout << "Usage: license_tool <genkeys|sign|create-demo> [args...]\n";
        return 1;
    }

    std::string cmd = argv[1];
    if (cmd == "genkeys") {
        std::string priv = argc > 2 ? argv[2] : "config/isislab_private_key.pem";
        std::string pub = argc > 3 ? argv[3] : "config/isislab_public_key.pem";
        if (generateKeypair(priv, pub)) {
            std::cout << "Keys generated successfully:\n  Private: " << priv << "\n  Public: " << pub << "\n";
            return 0;
        } else {
            std::cerr << "Failed to generate keypair.\n";
            return 1;
        }
    } else if (cmd == "create-demo") {
        std::string priv = argc > 2 ? argv[2] : "config/isislab_private_key.pem";
        std::string outFile = argc > 3 ? argv[3] : "config/isislab.lic";

        json lic = {
            {"product", "ISIS-LAB"},
            {"license_id", "LIC-2026-COMMERCIAL-001"},
            {"edition", "ENTERPRISE"},
            {"customer_id", "CUST-EG-ALEX-01"},
            {"customer_name", "Alexandria Specialized Clinical Laboratories"},
            {"issued_at", 1776211200},
            {"maintenance_end", 2091830400}, // 2036-04-14 (10-year horizon)
            {"max_workstations", 10},
            {"device_id", "ANY"},
            {"perpetual", true},
            {"features", {
                "CLINICAL_LIMS",
                "ADVANCED_INTERPRETATIONS",
                "BARCODE_PRINTING",
                "OFFLINE_BACKUP",
                "LONGITUDINAL_ANALYTICS",
                "LAB_TO_LAB_REFERRALS",
                "PATIENT_CONSENT"
            }}
        };

        std::string canonical = canonicalize(lic);
        std::string sig = signPayload(canonical, priv);
        if (sig.empty()) {
            std::cerr << "Failed to sign license with private key: " << priv << "\n";
            return 1;
        }

        lic["signature"] = sig;
        std::ofstream out(outFile);
        out << lic.dump(2);
        out.close();

        std::cout << "Signed demo license created: " << outFile << "\n";
        return 0;
    }

    std::cerr << "Unknown command: " << cmd << "\n";
    return 1;
}
