package com.BEPerfectSquat.BEPerfectSquat;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.env.Environment;

/** Defaults that the deployment relies on (docker-compose only overrides some of them). */
@SpringBootTest
class ConfigurationDefaultsTest {
    @Autowired
    private Environment environment;

    @Test
    void backendWaitsLongerThanThePythonAnalysisLimit() {
        // Python stops at PWR_MAX_ANALYSIS_SECONDS (600); the backend waits that plus 120 s
        assertEquals(720, environment.getProperty("pwr.analysis.read-timeout-seconds", Integer.class));
    }

    @Test
    void composeGivesShutdownMarginAndSetsBothTimeLimits() throws java.io.IOException {
        String compose = java.nio.file.Files.readString(java.nio.file.Path.of("..", "deploy", "docker-compose.yml"));
        // 30 s HTTP drain + 30 s analysis wait, plus margin before Docker kills the API
        org.junit.jupiter.api.Assertions.assertTrue(compose.contains("stop_grace_period: 90s"), "api stop_grace_period must be 90s");
        // Both limits come from the same .env so the read timeout stays above the analysis limit
        org.junit.jupiter.api.Assertions.assertTrue(compose.contains("PWR_MAX_ANALYSIS_SECONDS: ${PWR_MAX_ANALYSIS_SECONDS:-600}"));
        org.junit.jupiter.api.Assertions.assertTrue(compose.contains("PWR_ANALYSIS_READ_TIMEOUT_SECONDS: ${PWR_ANALYSIS_READ_TIMEOUT_SECONDS:-720}"));
    }

    @Test
    void restartsDrainRequestsAndGiveRunningAnalysesTimeToFinish() {
        // docker-compose stop_grace_period (90 s) covers the HTTP drain (30 s) plus the analysis wait (30 s) with margin
        assertEquals("graceful", environment.getProperty("server.shutdown"));
        assertEquals(30, environment.getProperty("pwr.analysis.shutdown-wait-seconds", Integer.class));
    }
}
