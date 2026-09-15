#ifndef OPENSYLAB_MICROBIOLOGY_H
#define OPENSYLAB_MICROBIOLOGY_H

#include <string>
#include <vector>

namespace opensylab {
namespace core {

class Antibiogram {
public:
  int id;
  int organismId;
  std::string antibioticName;
  std::string mic;
  std::string susceptibility; // S, I, R

  Antibiogram() : id(0), organismId(0) {}
};

class Organism {
public:
  int id;
  int cultureId;
  std::string organismName;
  std::string colonyCount;
  std::vector<Antibiogram> antibiograms;

  Organism() : id(0), cultureId(0) {}
};

class Culture {
public:
  int id;
  int orderItemId;
  int specimenId;
  std::string status;
  std::string comment;
  std::vector<Organism> organisms;

  Culture() : id(0), orderItemId(0), specimenId(0), status("PENDING") {}
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_MICROBIOLOGY_H
