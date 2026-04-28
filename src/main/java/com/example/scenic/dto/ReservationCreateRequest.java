package com.example.scenic.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.time.LocalDate;

@Data
public class ReservationCreateRequest {

    @NotNull(message = "预约日期不能为空")
    private LocalDate visitDate;

    @NotNull(message = "时间段不能为空")
    private Long slotId;

    @NotNull(message = "人数不能为空")
    @Min(value = 1, message = "至少预约1人")
    private Integer ticketCount;
}
