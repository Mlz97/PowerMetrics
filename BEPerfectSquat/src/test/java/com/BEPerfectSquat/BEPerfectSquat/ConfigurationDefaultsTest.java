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
    void restartsDrainRequestsAndGiveRunningAnalysesTimeToFinish() {
        // docker-compose stop_grace_period (60 s) covers the HTTP drain (30 s) plus the analysis wait (30 s)
        assertEquals("graceful", environment.getProperty("server.shutdown"));
        assertEquals(30, environment.getProperty("pwr.analysis.shutdown-wait-seconds", Integer.class));
    }
}
