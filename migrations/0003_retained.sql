-- Backfill once. After that, capacity checks read one row per tenant.
CREATE TABLE retained_messages (
  tenant TEXT PRIMARY KEY,
  total INTEGER NOT NULL CHECK (total >= 0)
);
INSERT INTO retained_messages (tenant, total)
  SELECT tenant, COUNT(*) FROM messages GROUP BY tenant;

CREATE TRIGGER count_retained_insert AFTER INSERT ON messages
BEGIN
  INSERT INTO retained_messages (tenant, total) VALUES (NEW.tenant, 1)
  ON CONFLICT (tenant) DO UPDATE SET total = total + 1;
END;

CREATE TRIGGER count_retained_delete AFTER DELETE ON messages
BEGIN
  UPDATE retained_messages SET total = total - 1 WHERE tenant = OLD.tenant;
END;
