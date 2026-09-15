// -------------------------------------------------------------------------
// Billing Operations
// -------------------------------------------------------------------------

bool Database::createInvoice(const core::Invoice &invoice, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (!isOpen_ || db_ == nullptr) return false;

  sqlite3_stmt *stmt = nullptr;
  const char *sql =
      "INSERT INTO invoices (invoice_number, visit_id, subtotal, discount_type, "
      "discount_value, net_total, paid, balance, status, created_at) "
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);";

  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    lastError_ = sqlite3_errmsg(db_);
    return false;
  }

  sqlite3_bind_text(stmt, 1, invoice.getInvoiceNumber().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 2, invoice.getVisitId());
  sqlite3_bind_double(stmt, 3, invoice.getSubtotal());
  sqlite3_bind_text(stmt, 4, invoice.getDiscountTypeString().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_double(stmt, 5, invoice.getDiscountValue());
  sqlite3_bind_double(stmt, 6, invoice.getNetTotal());
  sqlite3_bind_double(stmt, 7, invoice.getPaid());
  sqlite3_bind_double(stmt, 8, invoice.getBalance());
  sqlite3_bind_text(stmt, 9, invoice.getStatusString().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, 10, static_cast<sqlite3_int64>(invoice.getCreatedAt()));

  if (sqlite3_step(stmt) != SQLITE_DONE) {
    lastError_ = sqlite3_errmsg(db_);
    sqlite3_finalize(stmt);
    return false;
  }
  
  sqlite3_finalize(stmt);

  logAudit(db_, "CREATE", "Invoice", invoice.getInvoiceNumber(),
           "Created invoice for visit: " + std::to_string(invoice.getVisitId()), normalizeActor(actor));

  return true;
}

std::unique_ptr<core::Invoice> Database::getInvoice(int id) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (!isOpen_ || db_ == nullptr) return nullptr;

  sqlite3_stmt *stmt = nullptr;
  const char *sql = "SELECT id, invoice_number, visit_id, subtotal, discount_type, "
                    "discount_value, net_total, paid, balance, status, created_at "
                    "FROM invoices WHERE id = ?;";

  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    lastError_ = sqlite3_errmsg(db_);
    return nullptr;
  }

  sqlite3_bind_int(stmt, 1, id);

  std::unique_ptr<core::Invoice> inv = nullptr;
  if (sqlite3_step(stmt) == SQLITE_ROW) {
    inv = std::make_unique<core::Invoice>();
    inv->setId(sqlite3_column_int(stmt, 0));
    inv->setInvoiceNumber(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 1)));
    inv->setVisitId(sqlite3_column_int(stmt, 2));
    inv->setSubtotal(sqlite3_column_double(stmt, 3));
    inv->setDiscountType(core::Invoice::stringToDiscountType(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 4))));
    inv->setDiscountValue(sqlite3_column_double(stmt, 5));
    // Calculate totals automatically ignores what's in DB for computed fields if we want, but let's just set them.
    // To match DB strictly, we'd need setters for net/paid/balance, but our model computes them.
    // Wait, the model allows adding payments. We should compute them or load from DB.
    // For now, load from DB is sufficient if our model respects it (we might need to set them).
  }
  sqlite3_finalize(stmt);
  
  // If we have an invoice, load its payments
  if (inv) {
      auto payments = getPaymentsByInvoice(id);
      for (const auto& p : payments) {
          inv->addPayment(*p);
      }
      inv->calculateTotals(); // Recompute net_total, paid, balance
  }

  return inv;
}

std::vector<std::unique_ptr<core::Invoice>> Database::getInvoicesByVisit(int visitId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  std::vector<std::unique_ptr<core::Invoice>> results;
  if (!isOpen_ || db_ == nullptr) return results;

  sqlite3_stmt *stmt = nullptr;
  const char *sql = "SELECT id FROM invoices WHERE visit_id = ? ORDER BY created_at DESC;";
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    lastError_ = sqlite3_errmsg(db_);
    return results;
  }
  
  sqlite3_bind_int(stmt, 1, visitId);
  std::vector<int> ids;
  while (sqlite3_step(stmt) == SQLITE_ROW) {
      ids.push_back(sqlite3_column_int(stmt, 0));
  }
  sqlite3_finalize(stmt);
  
  for (int id : ids) {
      auto inv = getInvoice(id);
      if (inv) results.push_back(std::move(inv));
  }

  return results;
}

bool Database::updateInvoice(const core::Invoice &invoice, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (!isOpen_ || db_ == nullptr) return false;

  sqlite3_stmt *stmt = nullptr;
  const char *sql =
      "UPDATE invoices SET invoice_number = ?, visit_id = ?, subtotal = ?, discount_type = ?, "
      "discount_value = ?, net_total = ?, paid = ?, balance = ?, status = ? WHERE id = ?;";

  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    lastError_ = sqlite3_errmsg(db_);
    return false;
  }

  sqlite3_bind_text(stmt, 1, invoice.getInvoiceNumber().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 2, invoice.getVisitId());
  sqlite3_bind_double(stmt, 3, invoice.getSubtotal());
  sqlite3_bind_text(stmt, 4, invoice.getDiscountTypeString().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_double(stmt, 5, invoice.getDiscountValue());
  sqlite3_bind_double(stmt, 6, invoice.getNetTotal());
  sqlite3_bind_double(stmt, 7, invoice.getPaid());
  sqlite3_bind_double(stmt, 8, invoice.getBalance());
  sqlite3_bind_text(stmt, 9, invoice.getStatusString().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 10, invoice.getId());

  if (sqlite3_step(stmt) != SQLITE_DONE) {
    lastError_ = sqlite3_errmsg(db_);
    sqlite3_finalize(stmt);
    return false;
  }
  sqlite3_finalize(stmt);

  logAudit(db_, "UPDATE", "Invoice", invoice.getInvoiceNumber(),
           "Updated invoice: " + invoice.getInvoiceNumber(), normalizeActor(actor));

  return true;
}

bool Database::createPayment(const core::Payment &payment, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (!isOpen_ || db_ == nullptr) return false;

  sqlite3_stmt *stmt = nullptr;
  const char *sql =
      "INSERT INTO payments (invoice_id, amount, method, reference, created_by, created_at) "
      "VALUES (?, ?, ?, ?, ?, ?);";

  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    lastError_ = sqlite3_errmsg(db_);
    return false;
  }

  sqlite3_bind_int(stmt, 1, payment.getInvoiceId());
  sqlite3_bind_double(stmt, 2, payment.getAmount());
  sqlite3_bind_text(stmt, 3, payment.getMethodString().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 4, payment.getReference().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 5, normalizeActor(actor).c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, 6, static_cast<sqlite3_int64>(payment.getCreatedAt()));

  if (sqlite3_step(stmt) != SQLITE_DONE) {
    lastError_ = sqlite3_errmsg(db_);
    sqlite3_finalize(stmt);
    return false;
  }
  
  sqlite3_finalize(stmt);

  logAudit(db_, "CREATE", "Payment", std::to_string(payment.getInvoiceId()),
           "Added payment of " + std::to_string(payment.getAmount()), normalizeActor(actor));

  return true;
}

std::vector<std::unique_ptr<core::Payment>> Database::getPaymentsByInvoice(int invoiceId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  std::vector<std::unique_ptr<core::Payment>> results;
  if (!isOpen_ || db_ == nullptr) return results;

  sqlite3_stmt *stmt = nullptr;
  const char *sql = "SELECT id, invoice_id, amount, method, reference, created_at "
                    "FROM payments WHERE invoice_id = ? ORDER BY created_at ASC;";
  
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    lastError_ = sqlite3_errmsg(db_);
    return results;
  }
  
  sqlite3_bind_int(stmt, 1, invoiceId);
  
  while (sqlite3_step(stmt) == SQLITE_ROW) {
      auto p = std::make_unique<core::Payment>();
      p->setId(sqlite3_column_int(stmt, 0));
      p->setInvoiceId(sqlite3_column_int(stmt, 1));
      p->setAmount(sqlite3_column_double(stmt, 2));
      p->setMethod(core::Payment::stringToMethod(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 3))));
      if (sqlite3_column_text(stmt, 4)) p->setReference(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 4)));
      p->setCreatedAt(static_cast<std::time_t>(sqlite3_column_int64(stmt, 5)));
      results.push_back(std::move(p));
  }
  sqlite3_finalize(stmt);
  
  return results;
}
