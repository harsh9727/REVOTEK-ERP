# 6. Backend API Standards

## 6.1 API conventions
- Base path: `/api/v1`.
- Use REST resource naming and HTTP methods.
- JSON request and response bodies.
- HTTPS in every deployed environment.
- Validate all inputs on the server.
- Use pagination for collection endpoints.
- Use consistent status codes and error structure.
- Publish OpenAPI documentation.

## 6.2 Example endpoints
```text
POST   /api/v1/auth/login
POST   /api/v1/auth/logout
GET    /api/v1/auth/me

GET    /api/v1/employees
POST   /api/v1/employees
GET    /api/v1/employees/:employeeId
PATCH  /api/v1/employees/:employeeId
POST   /api/v1/employees/:employeeId/archive

GET    /api/v1/tasks
POST   /api/v1/tasks
GET    /api/v1/tasks/:taskId
PATCH  /api/v1/tasks/:taskId
POST   /api/v1/tasks/:taskId/status

POST   /api/v1/media/signature
POST   /api/v1/media
DELETE /api/v1/media/:mediaId
```

## 6.3 List query conventions
Example:
`GET /api/v1/employees?page=1&pageSize=25&search=amit&status=active&sortBy=createdAt&sortOrder=desc`

- Validate page and pageSize.
- Enforce a maximum page size.
- Allowlist sortable columns; never interpolate arbitrary user input into SQL identifiers.
- Return total count and pagination metadata.

## 6.4 Success response example
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "employeeCode": "EMP-0001"
  },
  "meta": {
    "requestId": "request-id"
  }
}
```

## 6.5 Error response example
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Please correct the highlighted fields.",
    "details": [
      { "field": "phone", "message": "Enter a valid phone number." }
    ]
  },
  "meta": {
    "requestId": "request-id"
  }
}
```

Do not return stack traces, SQL text, secrets or internal implementation details to clients.

## 6.6 HTTP status guidance
- `200` successful read/update.
- `201` resource created.
- `204` successful operation with no response body.
- `400` malformed request.
- `401` unauthenticated.
- `403` authenticated but not authorized.
- `404` resource not found.
- `409` conflict or duplicate state.
- `422` valid JSON but invalid business input (if adopted consistently).
- `429` rate limit.
- `500` unexpected server error.

## 6.7 Business logic
- Controllers should remain thin.
- Put business rules in services.
- Use transactions for multi-table state changes.
- Check permission and record scope before returning or mutating records.
- Use idempotency keys for retry-prone operations such as offline sync or payment callbacks.
- Do not trust totals, role names, employee IDs or prices supplied by the browser without server-side verification.
