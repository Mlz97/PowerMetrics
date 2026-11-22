-- Why an analysis ended in ERROR (AnalysisErrorCode name); null for any other state.
-- Plain ALTER TABLE accepted by both PostgreSQL and H2 (tests).
alter table analysis_session add column error_code varchar(40);
