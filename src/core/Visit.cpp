#include "core/Visit.h"

namespace opensylab {
namespace core {

Visit::Visit()
    : id_(0), visitId_(""), patientId_(0), visitDate_(std::time(nullptr)),
      physician_(""), notes_(""), createdAt_(std::time(nullptr)),
      updatedAt_(std::time(nullptr)) {}

Visit::Visit(const std::string &visitId, int patientId)
    : id_(0), visitId_(visitId), patientId_(patientId),
      visitDate_(std::time(nullptr)), physician_(""), notes_(""),
      createdAt_(std::time(nullptr)), updatedAt_(std::time(nullptr)) {}

} // namespace core
} // namespace opensylab
