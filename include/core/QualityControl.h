#ifndef OPENSYLAB_CORE_QUALITYCONTROL_H
#define OPENSYLAB_CORE_QUALITYCONTROL_H

#include <cmath>
#include <cstdint>
#include <string>
#include <vector>

namespace opensylab {
namespace core {

/**
 * @brief Represents a Quality Control (QC) control material lot for an analyte.
 * ISO 15189:2022 Clause 7.3.7 - Ensuring the validity of examination results.
 */
struct QcLot {
  int id{0};
  std::string testCode;     // e.g. "GLU", "ALT", "HB", "WBC"
  std::string controlName;  // e.g. "Bio-Rad Liquichek Level 1"
  std::string lotNumber;    // e.g. "LOT-GLU-2026A"
  int level{1};             // 1 = Low/Normal, 2 = High/Abnormal, 3 = Critical
  double targetMean{0.0};   // Expected target mean
  double targetSd{0.0};     // Target standard deviation (1 SD)
  std::string unit;         // e.g. "mg/dL", "U/L", "g/dL"
  std::string expirationDate;
  bool isActive{true};
  int64_t createdAt{0};

  [[nodiscard]] double getCv() const noexcept {
    if (targetMean == 0.0) return 0.0;
    return std::abs((targetSd / targetMean) * 100.0);
  }
};

/**
 * @brief Represents a single control run measurement and its Westgard status.
 */
struct QcRun {
  int id{0};
  int lotId{0};
  double value{0.0};
  double zScore{0.0};       // (value - targetMean) / targetSd
  std::string status;       // "PASS", "WARNING", "REJECTED"
  std::string violatedRules; // Comma-separated: "1_2s", "1_3s", "2_2s", "R_4s", "4_1s", "10_x"
  std::string operatorUser;
  std::string correctiveAction; // CAPA required under ISO 15189 when status == "REJECTED"
  int64_t runTime{0};
};

/**
 * @brief Outcome of a Westgard multi-rule evaluation.
 */
struct WestgardResult {
  std::string status{"PASS"}; // "PASS", "WARNING", "REJECTED"
  std::vector<std::string> violatedRules;
  double zScore{0.0};
  std::string summary;
};

/**
 * @brief Westgard Multi-Rule Quality Control Evaluation Engine.
 * Implements classical Westgard rules:
 * - 1-2s (Warning): |Z| > 2.0
 * - 1-3s (Rejection / Random Error): |Z| > 3.0
 * - 2-2s (Rejection / Systematic Error): 2 consecutive runs > +2.0 or < -2.0
 * - R-4s (Rejection / Random Error): |Z_curr - Z_prev| >= 4.0
 * - 4-1s (Rejection / Systematic Trend): 4 consecutive runs on the same side exceeding 1.0 SD
 * - 10-x (Rejection / Systematic Shift): 10 consecutive runs on the same side of the mean
 */
class WestgardEngine {
public:
  static WestgardResult evaluate(double measuredValue, double mean, double sd,
                                 const std::vector<double> &priorZScores) {
    WestgardResult res;
    if (sd <= 0.0) {
      res.zScore = 0.0;
      res.status = "PASS";
      return res;
    }

    const double z = (measuredValue - mean) / sd;
    res.zScore = z;

    const double absZ = std::abs(z);
    std::vector<std::string> violations;

    // Rule 1: 1-3s (Critical Random Error)
    if (absZ > 3.0) {
      violations.push_back("1_3s");
    }

    // Rule 2: 1-2s (Screening Warning)
    if (absZ > 2.0) {
      violations.push_back("1_2s");
    }

    // Consecutive historical checks require at least 1 prior run
    if (!priorZScores.empty()) {
      const double prevZ = priorZScores.back();

      // Rule 3: 2-2s (Systematic Error)
      if ((z > 2.0 && prevZ > 2.0) || (z < -2.0 && prevZ < -2.0)) {
        violations.push_back("2_2s");
      }

      // Rule 4: R-4s (Random Error)
      if (std::abs(z - prevZ) >= 4.0) {
        violations.push_back("R_4s");
      }
    }

    // Rule 5: 4-1s (Systematic Trend - requires 3 prior runs + current = 4)
    if (priorZScores.size() >= 3) {
      const size_t n = priorZScores.size();
      const double z1 = priorZScores[n - 1];
      const double z2 = priorZScores[n - 2];
      const double z3 = priorZScores[n - 3];
      if ((z > 1.0 && z1 > 1.0 && z2 > 1.0 && z3 > 1.0) ||
          (z < -1.0 && z1 < -1.0 && z2 < -1.0 && z3 < -1.0)) {
        violations.push_back("4_1s");
      }
    }

    // Rule 6: 10-x (Systematic Shift - requires 9 prior runs + current = 10)
    if (priorZScores.size() >= 9) {
      const size_t n = priorZScores.size();
      bool allPositive = (z > 0.0);
      bool allNegative = (z < 0.0);
      for (size_t i = n - 9; i < n; ++i) {
        if (priorZScores[i] <= 0.0) allPositive = false;
        if (priorZScores[i] >= 0.0) allNegative = false;
      }
      if (allPositive || allNegative) {
        violations.push_back("10_x");
      }
    }

    res.violatedRules = violations;

    // Determine final status
    bool hasRejection = false;
    for (const auto &v : violations) {
      if (v == "1_3s" || v == "2_2s" || v == "R_4s" || v == "4_1s" || v == "10_x") {
        hasRejection = true;
        break;
      }
    }

    if (hasRejection) {
      res.status = "REJECTED";
      res.summary = "Run REJECTED: Westgard violation (" + joinRules(violations) + "). Patient batch results hold required.";
    } else if (!violations.empty()) {
      res.status = "WARNING";
      res.summary = "Run WARNING: 1_2s rule triggered. Inspection of reagents and calibration advised.";
    } else {
      res.status = "PASS";
      res.summary = "Run PASSED: In-control within ±2.0 SD.";
    }

    return res;
  }

private:
  static std::string joinRules(const std::vector<std::string> &rules) {
    std::string s;
    for (size_t i = 0; i < rules.size(); ++i) {
      if (i > 0) s += ", ";
      s += rules[i];
    }
    return s;
  }
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_CORE_QUALITYCONTROL_H
