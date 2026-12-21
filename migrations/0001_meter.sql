CREATE TABLE experiment_seed (secret TEXT NOT NULL);
INSERT INTO experiment_seed VALUES (hex(randomblob(32)));

CREATE TABLE messages (
 id TEXT PRIMARY KEY,
 tenant TEXT NOT NULL,
 ref TEXT NOT NULL,
 campaign TEXT NOT NULL,
 prospect TEXT,
 mode TEXT NOT NULL,
 arm TEXT NOT NULL,
 origin TEXT NOT NULL,
 links TEXT NOT NULL,
 pixel TEXT UNIQUE,
 click TEXT UNIQUE,
 created INTEGER NOT NULL,
 sent INTEGER,
 replied INTEGER,
 positive INTEGER,
 UNIQUE (tenant,ref)
);
CREATE INDEX campaign_sends ON messages(tenant,campaign,sent);
CREATE INDEX sends ON messages(tenant,sent);
CREATE TABLE events (
 id TEXT PRIMARY KEY,
 message TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 suspected INTEGER NOT NULL,
 link INTEGER
);
CREATE INDEX timeline ON events(message,at);
