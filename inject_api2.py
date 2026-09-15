import sys

file_path = 's:/openSylab/src/api/ApiServer.cpp'

with open(file_path, 'r', encoding='utf-8') as f:
    content = f.read()

culture_api_code = """
    if (path == "/api/v1/results/culture" && isPost) {
      // Mock culture result injection
      return ApiResponse{201, "{\\"status\\":\\"success\\",\\"message\\":\\"Culture result submitted successfully.\\"}", "application/json"};
    }
"""

if 'path == "/api/v1/results/culture"' not in content:
    content = content.replace('    if (path == "/api/v1/orders" && isPost) {', culture_api_code + '\n    if (path == "/api/v1/orders" && isPost) {')
    with open(file_path, 'w', encoding='utf-8') as f:
        f.write(content)
    print("Injected culture API route.")
else:
    print("Culture API already exists.")
