package com.BEPerfectSquat.BEPerfectSquat.infrastructure.config;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

import org.junit.jupiter.api.Test;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

class AsyncConfigTest {

    @Test
    void shutdownLetsARunningAnalysisFinish() throws Exception {
        ThreadPoolTaskExecutor executor = new AsyncConfig().analysisExecutor(1, 1, 5);
        CountDownLatch started = new CountDownLatch(1);
        AtomicBoolean finished = new AtomicBoolean();
        AtomicBoolean interrupted = new AtomicBoolean();
        executor.execute(() -> {
            started.countDown();
            try {
                Thread.sleep(500);
                finished.set(true);
            } catch (InterruptedException e) {
                interrupted.set(true);
            }
        });
        assertTrue(started.await(5, TimeUnit.SECONDS));

        executor.shutdown();

        assertTrue(finished.get(), "the running analysis must complete before shutdown returns");
        assertFalse(interrupted.get());
    }

    @Test
    void shutdownWaitIsBounded() throws Exception {
        ThreadPoolTaskExecutor executor = new AsyncConfig().analysisExecutor(1, 1, 1);
        CountDownLatch started = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        executor.execute(() -> {
            started.countDown();
            try {
                release.await(30, TimeUnit.SECONDS);
            } catch (InterruptedException ignored) {
                Thread.currentThread().interrupt();
            }
        });
        assertTrue(started.await(5, TimeUnit.SECONDS));

        long begin = System.nanoTime();
        executor.shutdown();
        long waitedMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - begin);

        release.countDown();
        assertTrue(waitedMs < 5_000, "shutdown waited " + waitedMs + " ms, configured 1 s");
    }

    @Test
    void poolStillRejectsWhenFull() {
        // Previous behavior: bounded pool + queue, the upload answers 503 when both are full
        ThreadPoolTaskExecutor executor = new AsyncConfig().analysisExecutor(1, 1, 1);
        CountDownLatch release = new CountDownLatch(1);
        Runnable blocked = () -> {
            try {
                release.await(30, TimeUnit.SECONDS);
            } catch (InterruptedException ignored) {
                Thread.currentThread().interrupt();
            }
        };
        try {
            executor.execute(blocked);
            executor.execute(blocked);
            org.junit.jupiter.api.Assertions.assertThrows(org.springframework.core.task.TaskRejectedException.class,
                    () -> executor.execute(blocked));
        } finally {
            release.countDown();
            executor.shutdown();
        }
    }
}
