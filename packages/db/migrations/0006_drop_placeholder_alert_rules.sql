-- Phase 1's seed wrote alert rules with a placeholder 'web' channel. Defaults now come from ALERT_TYPES in
-- @gp/core, so those rows would only silence alerts: remove them.
DELETE FROM alert_rules WHERE channels = '["web"]';
