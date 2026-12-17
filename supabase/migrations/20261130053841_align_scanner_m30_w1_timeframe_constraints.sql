-- Allow the deployed scanner v37 M30-W1 analysis frames without removing
-- legacy timeframe pairs already present in historical signal/event rows.
-- This is a constraint-only change: it does not update or delete any records.

ALTER TABLE public.signal_records
  DROP CONSTRAINT IF EXISTS signal_records_timeframe_check;

ALTER TABLE public.signal_records
  ADD CONSTRAINT signal_records_timeframe_check
  CHECK (
    (timeframe = 'D1' AND granularity = 86400) OR
    (timeframe = 'H8' AND granularity = 28800) OR
    (timeframe = 'H4' AND granularity = 14400) OR
    (timeframe = 'H3' AND granularity = 10800) OR
    (timeframe = 'H2' AND granularity = 7200) OR
    (timeframe = 'H1' AND granularity = 3600) OR
    (timeframe = 'M30' AND granularity = 1800) OR
    (timeframe = 'M15' AND granularity = 900) OR
    (timeframe = 'M5' AND granularity = 300) OR
    (timeframe = 'M1' AND granularity = 60) OR
    (timeframe = 'H6' AND granularity = 21600) OR
    (timeframe = 'H12' AND granularity = 43200) OR
    (timeframe = 'W1' AND granularity = 604800)
  ) NOT VALID;

ALTER TABLE public.signal_records
  VALIDATE CONSTRAINT signal_records_timeframe_check;

ALTER TABLE public.push_events
  DROP CONSTRAINT IF EXISTS push_events_timeframe_check;

ALTER TABLE public.push_events
  ADD CONSTRAINT push_events_timeframe_check
  CHECK (
    payload->>'timeframe' IS NULL OR
    payload->>'timeframe' IN (
      'D1','H8','H4','H3','H2','H1','M30','M15','M5','M1',
      'H6','H12','W1','8/8','10/10','10TF'
    )
  ) NOT VALID;

ALTER TABLE public.push_events
  VALIDATE CONSTRAINT push_events_timeframe_check;
