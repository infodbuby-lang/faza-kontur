CREATE TABLE requests (
  id uuid PRIMARY KEY,
  number integer NOT NULL,
  title text NOT NULL,
  description text NOT NULL,
  effect text,
  department text NOT NULL,
  author_name text NOT NULL,
  device_id text NOT NULL,
  due_date date,
  urgency text NOT NULL CHECK (urgency IN ('low', 'normal', 'high', 'critical')),
  type text NOT NULL CHECK (type IN ('automation', 'integration', 'report', 'software', 'improvement', 'consultation')),
  links text,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewed', 'in_progress', 'done', 'deleted')),
  position text NOT NULL,
  result text,
  priority integer NOT NULL DEFAULT 2,
  effort_hours integer,
  planned_date date,
  actual_date date,
  delete_reason text,
  previous_status text,
  status_changed_at timestamptz NOT NULL DEFAULT now(),
  admin_opened_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE UNIQUE INDEX requests_number_idx ON requests (number);
CREATE INDEX requests_status_idx ON requests (status);
CREATE INDEX requests_position_idx ON requests (position);
CREATE INDEX requests_due_date_idx ON requests (due_date);
CREATE INDEX requests_device_id_idx ON requests (device_id);

CREATE TABLE subtasks (
  id uuid PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES requests (id),
  title text NOT NULL,
  done boolean NOT NULL DEFAULT false,
  due_date date,
  position text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE comments (
  id uuid PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES requests (id),
  body text NOT NULL,
  internal boolean NOT NULL DEFAULT false,
  author_role text NOT NULL,
  author_name text NOT NULL,
  seen_by_admin boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE attachments (
  id uuid PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES requests (id),
  pathname text NOT NULL,
  filename text NOT NULL,
  mime text NOT NULL,
  size integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE events (
  id uuid PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES requests (id),
  kind text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  actor text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tags (
  id uuid PRIMARY KEY,
  name text NOT NULL UNIQUE,
  deleted_at timestamptz
);

CREATE TABLE request_tags (
  request_id uuid NOT NULL REFERENCES requests (id),
  tag_id uuid NOT NULL REFERENCES tags (id),
  PRIMARY KEY (request_id, tag_id)
);

CREATE TABLE request_links (
  id uuid PRIMARY KEY,
  source_id uuid NOT NULL REFERENCES requests (id),
  target_id uuid NOT NULL REFERENCES requests (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL
);

CREATE TABLE rate_limits (
  key text PRIMARY KEY,
  count integer NOT NULL,
  reset_at timestamptz NOT NULL
);
