-- Runs once when the Postgres volume is first created.
CREATE EXTENSION IF NOT EXISTS postgis;

-- Separate database for the automated test suite.
CREATE DATABASE datemate_test OWNER datemate;
\connect datemate_test
CREATE EXTENSION IF NOT EXISTS postgis;
