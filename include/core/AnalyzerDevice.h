#ifndef OPENSYLAB_CORE_ANALYZERDEVICE_H
#define OPENSYLAB_CORE_ANALYZERDEVICE_H

#include <cstdint>
#include <sstream>
#include <string>
#include <vector>

namespace opensylab {
namespace core {

/**
 * @brief Represents a laboratory diagnostic instrument/analyzer connection.
 */
struct AnalyzerDevice {
  int id{0};
  std::string name;           // e.g. "Mindray BC-5000", "Sysmex XP-300", "Dirui CS-T240"
  std::string model;          // e.g. "BC-5000"
  std::string protocol;       // "ASTM", "HL7_25", "RAW_TEXT"
  std::string connectionType; // "TCP", "SERIAL"
  std::string hostIp{"127.0.0.1"};
  int port{5100};
  std::string comPort{"COM1"};
  int baudRate{9600};
  bool isEnabled{true};
  std::string status{"LISTENING"}; // "IDLE", "LISTENING", "CONNECTED", "ERROR"
  int64_t lastHeartbeat{0};
};

/**
 * @brief Represents a raw or parsed test result staged from an analyzer.
 */
struct AnalyzerResultRecord {
  int id{0};
  std::string analyzerName;
  std::string sampleBarcode;
  std::string testCode;
  std::string resultValue;
  std::string unit;
  std::string flag;
  std::string rawPacket;
  int64_t receivedAt{0};
  std::string status{"PENDING"}; // "PENDING", "MATCHED", "DISMISSED"
  int orderId{0};
};

/**
 * @brief Parser utility for ASTM 1394-97 instrument frames.
 * ASTM records start with a record identifier:
 * H = Header, P = Patient, O = Order/Specimen, R = Result, C = Comment, L = Terminator
 */
class AstmParser {
public:
  static std::vector<AnalyzerResultRecord> parseAstmPayload(const std::string &payload,
                                                            const std::string &analyzerName,
                                                            int64_t timestamp) {
    std::vector<AnalyzerResultRecord> results;
    std::istringstream stream(payload);
    std::string line;
    std::string currentBarcode;

    while (std::getline(stream, line)) {
      // Trim carriage returns and STX/ETX control characters
      std::string clean;
      for (char c : line) {
        if (c >= 32 && c <= 126) {
          clean += c;
        }
      }
      if (clean.empty()) continue;

      // Split record by ASTM field delimiter '|'
      std::vector<std::string> fields;
      std::string field;
      std::istringstream fieldStream(clean);
      while (std::getline(fieldStream, field, '|')) {
        fields.push_back(field);
      }

      if (fields.empty()) continue;
      const std::string recordType = fields[0];

      // Order Record: O|sequence|specimen_id|...
      if (recordType == "O" && fields.size() > 2) {
        currentBarcode = fields[2];
        // Strip caret prefixes if present e.g. "^^^BARCODE"
        const size_t caretPos = currentBarcode.rfind('^');
        if (caretPos != std::string::npos && caretPos + 1 < currentBarcode.size()) {
          currentBarcode = currentBarcode.substr(caretPos + 1);
        }
      }
      // Result Record: R|sequence|^^^test_code|value|units|reference_range|flags|...
      else if (recordType == "R" && fields.size() > 3) {
        std::string rawTest = fields[2];
        // Extract test code after carets e.g. "^^^WBC" -> "WBC"
        const size_t lastCaret = rawTest.rfind('^');
        std::string testCode = (lastCaret != std::string::npos) ? rawTest.substr(lastCaret + 1) : rawTest;
        std::string value = fields[3];
        std::string unit = (fields.size() > 4) ? fields[4] : "";
        std::string flag = (fields.size() > 6) ? fields[6] : "N";

        if (!testCode.empty() && !value.empty()) {
          AnalyzerResultRecord rec;
          rec.analyzerName = analyzerName;
          rec.sampleBarcode = currentBarcode.empty() ? "UNASSIGNED" : currentBarcode;
          rec.testCode = testCode;
          rec.resultValue = value;
          rec.unit = unit;
          rec.flag = flag;
          rec.rawPacket = clean;
          rec.receivedAt = timestamp;
          rec.status = "PENDING";
          rec.orderId = 0;
          results.push_back(rec);
        }
      }
    }

    return results;
  }
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_CORE_ANALYZERDEVICE_H
