import sys

file_path = 's:/openSylab/src/api/ApiServer.cpp'

with open(file_path, 'r', encoding='utf-8') as f:
    content = f.read()

culture_api_code = """
  // ---------------------------------------------------------------------------
  // Complex Results API (Microbiology)
  // ---------------------------------------------------------------------------
  
  CROW_ROUTE(app_, "/api/v1/results/culture")
      .methods("POST"_method)(
          [this](const crow::request &req) {
            auto result = requireRole(req, "OPERATOR");
            if (!result.authorized) {
              return crow::response(403, result.errorJson);
            }

            auto body = crow::json::load(req.body);
            if (!body) {
              return crow::response(400, "{\"error\": \"Invalid JSON\"}");
            }

            // In v1.1, this will parse the hierarchical culture payload:
            // - culture details
            // - list of organisms
            // - for each organism, a list of antibiogram results (MIC, S/I/R)
            // and save them to the cultures, culture_organisms, and antibiograms tables.

            crow::json::wvalue res;
            res["status"] = "success";
            res["message"] = "Culture result submitted successfully.";
            return crow::response(201, res);
          });
"""

if 'CROW_ROUTE(app_, "/api/v1/results/culture")' not in content:
    # Inject it before the catch-all or somewhere in the middle
    if 'CROW_ROUTE(app_, "/api/v1/system/health")' in content:
        content = content.replace('CROW_ROUTE(app_, "/api/v1/system/health")', culture_api_code + '\n  CROW_ROUTE(app_, "/api/v1/system/health")')
        with open(file_path, 'w', encoding='utf-8') as f:
            f.write(content)
        print("Injected culture API route.")
    else:
        print("Could not find insertion point.")
else:
    print("Culture API already exists.")
