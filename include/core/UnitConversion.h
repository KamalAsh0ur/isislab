#ifndef OPENSYLAB_UNITCONVERSION_H
#define OPENSYLAB_UNITCONVERSION_H

namespace opensylab {
namespace core {

class UnitConversion {
public:
  UnitConversion() = default;

  int getId() const { return id_; }
  void setId(int id) { id_ = id; }

  int getFromUnitId() const { return fromUnitId_; }
  void setFromUnitId(int id) { fromUnitId_ = id; }

  int getToUnitId() const { return toUnitId_; }
  void setToUnitId(int id) { toUnitId_ = id; }

  double getFactor() const { return factor_; }
  void setFactor(double factor) { factor_ = factor; }

private:
  int id_ = 0;
  int fromUnitId_ = 0;
  int toUnitId_ = 0;
  double factor_ = 1.0;
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_UNITCONVERSION_H
