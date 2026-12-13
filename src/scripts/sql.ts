// The text on the hall's back wall: a stored procedure from Revora's database (INFODBM_REVORA, db/03_additional_objects_v3.sql)
export const SQL = String.raw`
CREATE PROCEDURE dbo.sp_RegisterUser
    @AccountType        VARCHAR(10),      -- 'Individual' or 'Entity'
    -- personal address
    @DetailedHome        NVARCHAR(250),
    @City                NVARCHAR(50),
    @Province             NVARCHAR(50)   = 'Unspecified',
    @PostalCode           CHAR(4),
    -- government ID
    @GovtType             VARCHAR(15),
    @GovtNo               VARCHAR(20),
    -- entity-only (NULL/ignored when @AccountType = 'Individual')
    @BranchDetailedAddr   NVARCHAR(250)  = NULL,
    @BranchCity           NVARCHAR(50)   = NULL,
    @BranchProvince       NVARCHAR(50)   = NULL,
    @BranchPostalCode     CHAR(4)        = NULL,
    @EntityName           NVARCHAR(50)   = NULL,
    @TIN                  NCHAR(11)      = NULL,
    @SectorID              CHAR(6)        = NULL,
    -- user
    @Username             NCHAR(10),
    @PlainPassword        VARCHAR(100),
    @FirstName             NVARCHAR(50),
    @MiddleName            NVARCHAR(50)   = NULL,
    @LastName              NVARCHAR(50),
    @Suffix                NVARCHAR(50)   = NULL,
    @Email                 NVARCHAR(50),
    @PhoneNumber           CHAR(11),
    @BirthDate             DATE,
    @RoleID                BIT,
    @CategoryID            TINYINT,
    @NewUserID             CHAR(6) OUTPUT,
    @Region               NVARCHAR(50)   = 'Unspecified',
    @Barangay             NVARCHAR(50)   = 'Unspecified',
    @BranchRegion         NVARCHAR(50)   = 'Unspecified',
    @BranchBarangay       NVARCHAR(50)   = 'Unspecified'
AS
BEGIN
    SET NOCOUNT ON;
    BEGIN TRY
        BEGIN TRANSACTION RegisterUser;

        DECLARE @AddressID       CHAR(6);
        DECLARE @BranchAddressID CHAR(6);
        DECLARE @GovtID          CHAR(6);
        DECLARE @BranchID        CHAR(6);
        DECLARE @EntityID        CHAR(6);

        /* ── Address (personal): find-or-create across the geography
           hierarchy, inline (no shared sp_ResolveAddress helper). ── */
        DECLARE @RegionID INT, @ProvinceID INT, @CityID INT, @BarangayID INT;

        SELECT @RegionID = RegionID FROM dbo.Region WHERE RegionName = @Region;
        IF @RegionID IS NULL
        BEGIN
            INSERT INTO dbo.Region (RegionName) VALUES (@Region);
            SET @RegionID = SCOPE_IDENTITY();
        END

        SELECT @ProvinceID = ProvinceID FROM dbo.Province WHERE ProvinceName = @Province AND RegionID = @RegionID;
        IF @ProvinceID IS NULL
        BEGIN
            INSERT INTO dbo.Province (RegionID, ProvinceName) VALUES (@RegionID, @Province);
            SET @ProvinceID = SCOPE_IDENTITY();
        END

        SELECT @CityID = CityID FROM dbo.CityMunicipality WHERE CityName = @City AND ProvinceID = @ProvinceID;
        IF @CityID IS NULL
        BEGIN
            INSERT INTO dbo.CityMunicipality (ProvinceID, CityName) VALUES (@ProvinceID, @City);
            SET @CityID = SCOPE_IDENTITY();
        END

        SELECT @BarangayID = BarangayID FROM dbo.Barangay WHERE BarangayName = @Barangay AND CityID = @CityID;
        IF @BarangayID IS NULL
        BEGIN
            INSERT INTO dbo.Barangay (CityID, BarangayName, PostalCode) VALUES (@CityID, @Barangay, @PostalCode);
            SET @BarangayID = SCOPE_IDENTITY();
        END
        ELSE IF (SELECT PostalCode FROM dbo.Barangay WHERE BarangayID = @BarangayID) <> @PostalCode
        BEGIN
            UPDATE dbo.Barangay SET PostalCode = @PostalCode WHERE BarangayID = @BarangayID;
        END

        SELECT @AddressID = AddressID FROM dbo.Address WHERE DetailedAddress = @DetailedHome AND BarangayID = @BarangayID;
        IF @AddressID IS NULL
        BEGIN
            SET @AddressID = 'A' + RIGHT('00000' + CAST(
                ISNULL((SELECT MAX(CAST(SUBSTRING(AddressID, 2, 5) AS INT)) FROM dbo.Address), 0) + 1
            AS VARCHAR), 5);
            INSERT INTO dbo.Address (AddressID, BarangayID, DetailedAddress)
            VALUES (@AddressID, @BarangayID, @DetailedHome);
        END

        /* ── Government ID ── */
        SET @GovtID = 'G' + RIGHT('00000' + CAST(
            ISNULL((SELECT MAX(CAST(SUBSTRING(GovtID, 2, 5) AS INT)) FROM dbo.GID), 0) + 1
        AS VARCHAR), 5);
        INSERT INTO dbo.GID (GovtID, GovtType, GovtNo)
        VALUES (@GovtID, @GovtType, @GovtNo);
`;
